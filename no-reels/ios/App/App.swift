import UIKit
import WebKit

private let homeURL = URL(string: "https://www.instagram.com/")!
private let inboxURL = URL(string: "https://www.instagram.com/direct/inbox/")!

// no-reels.user.js의 isReels와 같은 규칙
func isReels(_ url: URL) -> Bool {
    guard isInstagram(url) else { return false }
    let path = url.path + "/"
    if path.range(of: "^/(stories|direct|accounts)/", options: .regularExpression) != nil { return false }
    return path.range(of: "^/([^/]+/)?reels?/", options: .regularExpression) != nil
}

func isInstagram(_ url: URL) -> Bool {
    guard let host = url.host?.lowercased() else { return false }
    return host == "instagram.com" || host.hasSuffix(".instagram.com")
}

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        let window = UIWindow(frame: UIScreen.main.bounds)
        window.rootViewController = WebViewController()
        window.makeKeyAndVisible()
        self.window = window
        return true
    }
}

final class WebViewController: UIViewController, WKNavigationDelegate, WKUIDelegate {
    private var webView: WKWebView!

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground

        // 차단 스크립트를 못 읽으면 릴스가 그대로 보이므로 실행하지 않는다.
        guard let file = Bundle.main.url(forResource: "no-reels.user", withExtension: "js"),
              let source = try? String(contentsOf: file, encoding: .utf8) else {
            fatalError("no-reels.user.js missing from app bundle")
        }

        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.applicationNameForUserAgent = "Version/18.0 Mobile/15E148 Safari/604.1"
        config.userContentController.addUserScript(
            WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true))

        webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(webView)
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: safe.topAnchor),
            webView.bottomAnchor.constraint(equalTo: safe.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor)
        ])

        let refresh = UIRefreshControl()
        refresh.addTarget(self, action: #selector(reloadPage(_:)), for: .valueChanged)
        webView.scrollView.refreshControl = refresh

        webView.load(URLRequest(url: homeURL))
    }

    @objc private func reloadPage(_ sender: UIRefreshControl) {
        if webView.url == nil { webView.load(URLRequest(url: homeURL)) } else { webView.reload() }
        sender.endRefreshing()
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url, action.targetFrame?.isMainFrame != false else {
            return decisionHandler(.allow)
        }
        if isReels(url) {
            decisionHandler(.cancel)
            webView.load(URLRequest(url: inboxURL))
            return
        }
        // 인스타 앱 열기 같은 앱 전용 주소는 무시
        guard ["https", "http", "about", "blob", "data"].contains(url.scheme?.lowercased() ?? "") else {
            return decisionHandler(.cancel)
        }
        decisionHandler(.allow)
    }

    // 새 창으로 열리는 링크: 인스타는 이 앱에서, 나머지는 Safari에서
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard let url = action.request.url else { return nil }
        if url.host?.lowercased() == "l.instagram.com" || !isInstagram(url) {
            if ["https", "http"].contains(url.scheme?.lowercased() ?? "") { UIApplication.shared.open(url) }
        } else {
            webView.load(action.request)
        }
        return nil
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
                 withError error: Error) {
        let error = error as NSError
        guard error.domain == NSURLErrorDomain, error.code != NSURLErrorCancelled else { return }
        let alert = UIAlertController(title: "연결할 수 없어요", message: error.localizedDescription,
                                      preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "다시 시도", style: .default) { _ in
            webView.load(URLRequest(url: webView.url ?? homeURL))
        })
        present(alert, animated: true)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

    // 웹 페이지가 띄우는 알림/확인 창
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "확인", style: .default) { _ in completionHandler() })
        present(alert, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "취소", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "확인", style: .default) { _ in completionHandler(true) })
        present(alert, animated: true)
    }
}
