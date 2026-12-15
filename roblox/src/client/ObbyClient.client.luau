--[[
	용암 탈출 오비 (Lava Escape Obby) - 클라이언트 스크립트
	위치: StarterPlayer > StarterPlayerScripts

	화면 UI(스테이지, 타이머, 코인, 버튼, 알림)와 코인 회전 효과를 담당합니다.
]]

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local TweenService = game:GetService("TweenService")
local CollectionService = game:GetService("CollectionService")

local player = Players.LocalPlayer
local remote = ReplicatedStorage:WaitForChild("ObbyRemote") :: RemoteEvent
local leaderstats = player:WaitForChild("leaderstats")
local stageValue = leaderstats:WaitForChild("Stage") :: IntValue
local coinsValue = leaderstats:WaitForChild("Coins") :: IntValue
local winsValue = leaderstats:WaitForChild("Wins") :: IntValue

local FONT = Enum.Font.GothamBold

---------------------------------------------------------------------
-- UI 만들기
---------------------------------------------------------------------
local function corner(parent: Instance, radius: number)
	local c = Instance.new("UICorner")
	c.CornerRadius = UDim.new(0, radius)
	c.Parent = parent
end

local function label(parent: Instance, size: UDim2, pos: UDim2, text: string, textSize: number): TextLabel
	local l = Instance.new("TextLabel")
	l.Size = size
	l.Position = pos
	l.BackgroundTransparency = 1
	l.Text = text
	l.TextColor3 = Color3.new(1, 1, 1)
	l.TextSize = textSize
	l.Font = FONT
	l.Parent = parent
	return l
end

local gui = Instance.new("ScreenGui")
gui.Name = "ObbyHUD"
gui.ResetOnSpawn = false
gui.IgnoreGuiInset = false
gui.Parent = player:WaitForChild("PlayerGui")

-- 상단 정보 패널
local panel = Instance.new("Frame")
panel.AnchorPoint = Vector2.new(0.5, 0)
panel.Position = UDim2.new(0.5, 0, 0, 8)
panel.Size = UDim2.fromOffset(360, 64)
panel.BackgroundColor3 = Color3.fromRGB(20, 20, 28)
panel.BackgroundTransparency = 0.25
panel.Parent = gui
corner(panel, 12)

local stageLabel = label(panel, UDim2.new(0.4, 0, 1, 0), UDim2.fromScale(0, 0), "", 22)
local timerLabel = label(panel, UDim2.new(0.32, 0, 1, 0), UDim2.fromScale(0.4, 0), "00:00.0", 22)
timerLabel.TextColor3 = Color3.fromRGB(255, 220, 120)
local coinLabel = label(panel, UDim2.new(0.28, 0, 1, 0), UDim2.fromScale(0.72, 0), "", 22)
coinLabel.TextColor3 = Color3.fromRGB(255, 200, 40)

local bestLabel = label(gui, UDim2.fromOffset(360, 20), UDim2.new(0.5, -180, 0, 76), "", 14)
bestLabel.TextColor3 = Color3.fromRGB(220, 220, 230)
bestLabel.TextStrokeTransparency = 0.5

-- 진행 바
local barBack = Instance.new("Frame")
barBack.AnchorPoint = Vector2.new(0.5, 0)
barBack.Position = UDim2.new(0.5, 0, 0, 98)
barBack.Size = UDim2.fromOffset(300, 8)
barBack.BackgroundColor3 = Color3.fromRGB(40, 40, 50)
barBack.Parent = gui
corner(barBack, 4)
local barFill = Instance.new("Frame")
barFill.Size = UDim2.fromScale(0, 1)
barFill.BackgroundColor3 = Color3.fromRGB(72, 199, 116)
barFill.Parent = barBack
corner(barFill, 4)

-- 버튼
local function button(text: string, color: Color3, pos: UDim2): TextButton
	local b = Instance.new("TextButton")
	b.AnchorPoint = Vector2.new(1, 1)
	b.Position = pos
	b.Size = UDim2.fromOffset(170, 44)
	b.BackgroundColor3 = color
	b.Text = text
	b.TextColor3 = Color3.new(1, 1, 1)
	b.TextSize = 18
	b.Font = FONT
	b.AutoButtonColor = true
	b.Parent = gui
	corner(b, 10)
	return b
end

local skipCost = remote:GetAttribute("SkipCost") or 25
local skipButton = button(("⏭ 스킵 (%d 코인)"):format(skipCost), Color3.fromRGB(230, 150, 20), UDim2.new(1, -16, 1, -16))
local restartButton = button("↺ 처음부터", Color3.fromRGB(80, 90, 110), UDim2.new(1, -16, 1, -68))

-- 알림 (토스트)
local toastLabel = label(gui, UDim2.fromOffset(600, 50), UDim2.new(0.5, -300, 0.22, 0), "", 30)
toastLabel.TextStrokeTransparency = 0.2
toastLabel.TextTransparency = 1
toastLabel.TextStrokeTransparency = 1

---------------------------------------------------------------------
-- UI 갱신
---------------------------------------------------------------------
local function formatTime(seconds: number): string
	seconds = math.max(0, seconds)
	local minutes = math.floor(seconds / 60)
	return ("%02d:%04.1f"):format(minutes, seconds - minutes * 60)
end

local function refresh()
	local total = remote:GetAttribute("TotalStages") or 10
	stageLabel.Text = ("🚩 %d / %d"):format(stageValue.Value, total)
	coinLabel.Text = ("🪙 %d"):format(coinsValue.Value)
	local best = player:GetAttribute("BestTime")
	bestLabel.Text = ("🏆 완주 %d회   ⏱ 최고 기록 %s"):format(winsValue.Value, best and formatTime(best) or "--")
	TweenService:Create(barFill, TweenInfo.new(0.3), {
		Size = UDim2.fromScale((stageValue.Value - 1) / math.max(1, total - 1), 1),
	}):Play()
end

stageValue.Changed:Connect(refresh)
coinsValue.Changed:Connect(refresh)
winsValue.Changed:Connect(refresh)
player:GetAttributeChangedSignal("BestTime"):Connect(refresh)
remote:GetAttributeChangedSignal("TotalStages"):Connect(refresh)
refresh()

local toastId = 0
local function showToast(text: string, color: Color3)
	toastId += 1
	local myId = toastId
	toastLabel.Text = text
	toastLabel.TextColor3 = color
	toastLabel.TextTransparency = 0
	toastLabel.TextStrokeTransparency = 0.2
	task.delay(2.5, function()
		if myId == toastId then
			TweenService:Create(toastLabel, TweenInfo.new(0.5), { TextTransparency = 1, TextStrokeTransparency = 1 }):Play()
		end
	end)
end

remote.OnClientEvent:Connect(function(kind, text, color)
	if kind == "Toast" then
		showToast(text, color)
	end
end)

skipButton.Activated:Connect(function()
	remote:FireServer("Skip")
end)

local confirmRestart = false
restartButton.Activated:Connect(function()
	if not confirmRestart then
		confirmRestart = true
		restartButton.Text = "정말요? 다시 클릭"
		task.delay(3, function()
			confirmRestart = false
			restartButton.Text = "↺ 처음부터"
		end)
		return
	end
	confirmRestart = false
	restartButton.Text = "↺ 처음부터"
	remote:FireServer("Restart")
end)

---------------------------------------------------------------------
-- 매 프레임: 타이머 + 코인 회전
---------------------------------------------------------------------
RunService.RenderStepped:Connect(function()
	local start = player:GetAttribute("RunStart")
	if start then
		timerLabel.Text = "⏱ " .. formatTime(workspace:GetServerTimeNow() - start)
	end

	local t = os.clock()
	for _, c in ipairs(CollectionService:GetTagged("ObbyCoin")) do
		local base = c:GetAttribute("BasePos")
		if base and c:IsA("BasePart") then
			c.CFrame = CFrame.new(base + Vector3.new(0, math.sin(t * 2 + base.Z) * 0.4, 0)) * CFrame.Angles(0, t * 2.5, 0)
		end
	end
end)
