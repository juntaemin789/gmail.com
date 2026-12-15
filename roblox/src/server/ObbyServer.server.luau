--[[
	용암 탈출 오비 (Lava Escape Obby) - 서버 스크립트
	위치: ServerScriptService

	이 스크립트 하나가 맵 전체(10개 스테이지)를 자동으로 만들고,
	체크포인트 / 용암 / 코인 / 스킵 / 우승 / 데이터 저장을 처리합니다.
]]

local Players = game:GetService("Players")
local RunService = game:GetService("RunService")
local TweenService = game:GetService("TweenService")
local DataStoreService = game:GetService("DataStoreService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local CollectionService = game:GetService("CollectionService")
local Lighting = game:GetService("Lighting")

---------------------------------------------------------------------
-- 설정
---------------------------------------------------------------------
local Config = {
	BaseHeight = 10, -- 코스 시작 높이
	SkipCost = 25, -- 스테이지 스킵 가격 (코인)
	CoinValue = 1, -- 코인 1개 가치
	CoinRespawnTime = 15, -- 코인 재생성 시간(초)
	WinReward = 50, -- 완주 보상 코인
	RespawnTime = 1.5,
	DataStoreName = "LavaEscapeObby_v1",
}

local Colors = {
	Platform = Color3.fromRGB(99, 179, 237),
	PlatformAlt = Color3.fromRGB(246, 173, 85),
	Lava = Color3.fromRGB(255, 85, 0),
	Kill = Color3.fromRGB(230, 30, 50),
	Checkpoint = Color3.fromRGB(72, 199, 116),
	Vanish = Color3.fromRGB(180, 120, 255),
	Conveyor = Color3.fromRGB(70, 70, 80),
	Truss = Color3.fromRGB(200, 200, 210),
	Gold = Color3.fromRGB(255, 200, 40),
}

Players.RespawnTime = Config.RespawnTime

-- 클라이언트와 통신할 RemoteEvent
local remote = Instance.new("RemoteEvent")
remote.Name = "ObbyRemote"
remote:SetAttribute("SkipCost", Config.SkipCost)
remote.Parent = ReplicatedStorage

-- 기본 Baseplate / SpawnLocation 제거 (코스 아래에서 안전하게 서있지 못하게)
for _, inst in ipairs(workspace:GetChildren()) do
	if inst:IsA("SpawnLocation") or (inst:IsA("BasePart") and inst.Name == "Baseplate") then
		inst:Destroy()
	end
end

-- 분위기
Lighting.ClockTime = 17.5
if not Lighting:FindFirstChildOfClass("Atmosphere") then
	local atmosphere = Instance.new("Atmosphere")
	atmosphere.Density = 0.3
	atmosphere.Color = Color3.fromRGB(255, 190, 150)
	atmosphere.Decay = Color3.fromRGB(120, 60, 40)
	atmosphere.Parent = Lighting
end

---------------------------------------------------------------------
-- 맵 생성 도우미
---------------------------------------------------------------------
local mapFolder = Instance.new("Folder")
mapFolder.Name = "ObbyMap"
mapFolder.Parent = workspace

local movers = {} -- Heartbeat 로 움직이는 파트들
local dynamicKillParts = {} -- 움직이는 킬 파트 (겹침 검사)

local function newPart(parent: Instance, props: { [string]: any }, className: string?): BasePart
	local p = Instance.new(className or "Part") :: BasePart
	p.Anchored = true
	p.TopSurface = Enum.SurfaceType.Smooth
	p.BottomSurface = Enum.SurfaceType.Smooth
	p.Material = Enum.Material.SmoothPlastic
	for key, value in pairs(props) do
		(p :: any)[key] = value
	end
	p.Parent = parent
	return p
end

-- 윗면 중앙 좌표(topCenter)를 기준으로 블록 생성
local function block(parent, name, size: Vector3, topCenter: Vector3, color: Color3, material: Enum.Material?)
	return newPart(parent, {
		Name = name,
		Size = size,
		Position = topCenter - Vector3.new(0, size.Y / 2, 0),
		Color = color,
		Material = material or Enum.Material.SmoothPlastic,
	})
end

-- 세워진 원기둥 (윗면 중앙 기준)
local function pillar(parent, name, height: number, diameter: number, topCenter: Vector3, color: Color3)
	local p = newPart(parent, {
		Name = name,
		Shape = Enum.PartType.Cylinder,
		Size = Vector3.new(height, diameter, diameter),
		Color = color,
	})
	p.CFrame = CFrame.new(topCenter - Vector3.new(0, height / 2, 0)) * CFrame.Angles(0, 0, math.rad(90))
	return p
end

local function killFromHit(hit: BasePart)
	local model = hit:FindFirstAncestorOfClass("Model")
	if not model or not Players:GetPlayerFromCharacter(model) then
		return
	end
	local humanoid = model:FindFirstChildOfClass("Humanoid")
	if humanoid and humanoid.Health > 0 then
		humanoid.Health = 0
	end
end

local function makeKill(part: BasePart)
	CollectionService:AddTag(part, "KillBrick")
	part.Touched:Connect(killFromHit)
end

-- 시작점(s)부터 length 만큼 아래에 용암 깔기
local function lava(parent, s: Vector3, length: number, width: number, depth: number?)
	local p = block(
		parent,
		"Lava",
		Vector3.new(width, 1, length),
		Vector3.new(s.X, s.Y - (depth or 5), s.Z + length / 2),
		Colors.Lava,
		Enum.Material.Neon
	)
	makeKill(p)
	return p
end

local function addLinearMover(part: BasePart, amplitude: Vector3, period: number, phase: number)
	table.insert(movers, {
		kind = "linear",
		part = part,
		base = part.CFrame,
		amplitude = amplitude,
		omega = 2 * math.pi / period,
		phase = phase,
	})
end

local function addSpinner(part: BasePart, speed: number)
	table.insert(movers, { kind = "spin", part = part, base = part.CFrame, speed = speed })
end

local coinCount = 0
local function coin(parent, position: Vector3)
	coinCount += 1
	local c = newPart(parent, {
		Name = "Coin",
		Shape = Enum.PartType.Cylinder,
		Size = Vector3.new(0.4, 2.5, 2.5),
		Color = Colors.Gold,
		Material = Enum.Material.Neon,
		CanCollide = false,
		CFrame = CFrame.new(position),
	})
	c:SetAttribute("BasePos", position)
	CollectionService:AddTag(c, "ObbyCoin")
	return c
end

local function billboard(parent: BasePart, text: string, color: Color3, height: number?)
	local gui = Instance.new("BillboardGui")
	gui.Size = UDim2.fromOffset(220, 60)
	gui.StudsOffset = Vector3.new(0, height or 5, 0)
	gui.MaxDistance = 80
	gui.AlwaysOnTop = false
	local label = Instance.new("TextLabel")
	label.Size = UDim2.fromScale(1, 1)
	label.BackgroundTransparency = 1
	label.Text = text
	label.TextColor3 = color
	label.TextStrokeTransparency = 0
	label.TextScaled = true
	label.Font = Enum.Font.GothamBlack
	label.Parent = gui
	gui.Parent = parent
end

---------------------------------------------------------------------
-- 스테이지 정의
-- 각 함수는 (폴더, 시작점 s) 를 받고 다음 체크포인트의 뒤쪽 가장자리 좌표를 반환
-- s = 이전 체크포인트 앞쪽 가장자리의 윗면 중앙
---------------------------------------------------------------------
local stages = {}

-- 1. 점프 연습
stages[1] = function(f, s: Vector3)
	local z = s.Z
	local offsets = { { -3, 0 }, { 3, 1 }, { -2, 2 }, { 3, 3 }, { 0, 4 } }
	for i, o in ipairs(offsets) do
		z += 5 + 3
		local top = Vector3.new(s.X + o[1], s.Y + o[2], z)
		block(f, "Jump" .. i, Vector3.new(6, 1, 6), top, i % 2 == 0 and Colors.PlatformAlt or Colors.Platform)
		if i == 3 then
			coin(f, top + Vector3.new(0, 3, 0))
		end
		z += 3
	end
	lava(f, s, z + 5 - s.Z, 30)
	return Vector3.new(s.X, s.Y + 4, z + 5)
end

-- 2. 용암 징검다리
stages[2] = function(f, s: Vector3)
	local z = s.Z
	local xs = { 0, -4, 3, -2, 4, 0 }
	for i, x in ipairs(xs) do
		z += 4 + 2
		pillar(f, "Stone" .. i, 1, 4, Vector3.new(s.X + x, s.Y, z), Color3.fromRGB(90, 90, 100))
		if i == 4 then
			coin(f, Vector3.new(s.X + x, s.Y + 3, z))
		end
		z += 2
	end
	lava(f, s, z + 4 - s.Z, 26, 3)
	return Vector3.new(s.X, s.Y, z + 4)
end

-- 3. 움직이는 발판
stages[3] = function(f, s: Vector3)
	local z = s.Z
	local periods = { 4, 5, 3.5 }
	for i, period in ipairs(periods) do
		z += 4 + 4
		local p = block(f, "Mover" .. i, Vector3.new(8, 1, 8), Vector3.new(s.X, s.Y, z), Colors.PlatformAlt)
		addLinearMover(p, Vector3.new(9, 0, 0), period, i * 1.7)
		z += 4
	end
	coin(f, Vector3.new(s.X, s.Y + 3, s.Z + 20))
	lava(f, s, z + 4 - s.Z, 40)
	return Vector3.new(s.X, s.Y, z + 4)
end

-- 4. 회전 막대
stages[4] = function(f, s: Vector3)
	local length = 44
	block(f, "Walkway", Vector3.new(8, 1, length), Vector3.new(s.X, s.Y, s.Z + length / 2), Colors.Platform)
	for i, zOff in ipairs({ 13, 31 }) do
		local center = Vector3.new(s.X, s.Y, s.Z + zOff)
		pillar(f, "Hub" .. i, 3, 2, center + Vector3.new(0, 3, 0), Colors.Truss)
		local bar = newPart(f, {
			Name = "SpinBar" .. i,
			Size = Vector3.new(20, 1, 1),
			Color = Colors.Kill,
			Material = Enum.Material.Neon,
			CanCollide = false,
			CFrame = CFrame.new(center + Vector3.new(0, 1.5, 0)),
		})
		addSpinner(bar, i == 1 and 2 or -2.6)
		table.insert(dynamicKillParts, bar)
	end
	coin(f, Vector3.new(s.X + 2.5, s.Y + 3, s.Z + 22))
	lava(f, s, length, 30)
	return Vector3.new(s.X, s.Y, s.Z + length)
end

-- 5. 사라지는 발판
local function makeVanishing(p: BasePart)
	local busy = false
	p.Touched:Connect(function(hit)
		if busy then
			return
		end
		local model = hit:FindFirstAncestorOfClass("Model")
		if not model or not Players:GetPlayerFromCharacter(model) then
			return
		end
		busy = true
		TweenService:Create(p, TweenInfo.new(0.6), { Transparency = 0.85 }):Play()
		task.wait(0.6)
		p.CanCollide = false
		task.wait(2.5)
		p.CanCollide = true
		p.Transparency = 0
		busy = false
	end)
end

stages[5] = function(f, s: Vector3)
	local z = s.Z
	for i = 1, 7 do
		z += 3 + 3
		local x = (i % 2 == 0) and 2 or -2
		local p = block(f, "Vanish" .. i, Vector3.new(6, 1, 6), Vector3.new(s.X + x, s.Y, z), Colors.Vanish, Enum.Material.Glass)
		makeVanishing(p)
		if i == 5 then
			coin(f, Vector3.new(s.X + x, s.Y + 3, z))
		end
		z += 3
	end
	lava(f, s, z + 3 - s.Z, 30)
	return Vector3.new(s.X, s.Y, z + 3)
end

-- 6. 트러스 오르기
stages[6] = function(f, s: Vector3)
	local height = 24
	block(f, "Floor", Vector3.new(8, 1, 8), Vector3.new(s.X, s.Y, s.Z + 4), Colors.Platform)
	newPart(f, {
		Name = "Truss",
		Size = Vector3.new(2, height, 2),
		Position = Vector3.new(s.X, s.Y + height / 2, s.Z + 9),
		Color = Colors.Truss,
		Material = Enum.Material.Metal,
	}, "TrussPart")
	local topY = s.Y + height
	block(f, "TopPlatform", Vector3.new(10, 1, 10), Vector3.new(s.X, topY, s.Z + 15), Colors.PlatformAlt)
	coin(f, Vector3.new(s.X, topY + 3, s.Z + 15))
	-- 트러스 옆 장식 용암 기둥 (닿으면 아웃!)
	for _, side in ipairs({ -1, 1 }) do
		local danger = block(
			f,
			"LavaColumn",
			Vector3.new(1, height - 6, 1),
			Vector3.new(s.X + side * 4.5, s.Y + height - 3, s.Z + 9),
			Colors.Kill,
			Enum.Material.Neon
		)
		makeKill(danger)
	end
	lava(f, s, 24, 30)
	return Vector3.new(s.X, topY, s.Z + 24)
end

-- 7. 외줄 타기
stages[7] = function(f, s: Vector3)
	local z = s.Z
	local xs = { 0, 4, -3 }
	for i, x in ipairs(xs) do
		z += 2.5
		block(f, "Beam" .. i, Vector3.new(1.5, 1, 14), Vector3.new(s.X + x, s.Y, z + 7), Colors.Truss, Enum.Material.Wood)
		z += 14
	end
	coin(f, Vector3.new(s.X + 4, s.Y + 3, s.Z + 23))
	lava(f, s, z + 3 - s.Z, 30, 8)
	return Vector3.new(s.X, s.Y, z + 3)
end

-- 8. 컨베이어 벨트
stages[8] = function(f, s: Vector3)
	local segment = 12
	for i = 1, 3 do
		local p = block(
			f,
			"Conveyor" .. i,
			Vector3.new(12, 1, segment),
			Vector3.new(s.X, s.Y, s.Z + (i - 0.5) * segment),
			i % 2 == 0 and Colors.Conveyor or Color3.fromRGB(50, 50, 60),
			Enum.Material.DiamondPlate
		)
		-- 고정 파트에 속도를 주면 위에 선 플레이어를 밀어냄
		p.AssemblyLinearVelocity = Vector3.new(i % 2 == 0 and -10 or 10, 0, 0)
		billboard(p, i % 2 == 0 and "◀◀◀" or "▶▶▶", Color3.new(1, 1, 1), 1.5)
	end
	coin(f, Vector3.new(s.X - 4, s.Y + 3, s.Z + 18))
	lava(f, s, segment * 3, 40)
	return Vector3.new(s.X, s.Y, s.Z + segment * 3)
end

-- 9. 프레스 기계
stages[9] = function(f, s: Vector3)
	local length = 40
	block(f, "Walkway", Vector3.new(10, 1, length), Vector3.new(s.X, s.Y, s.Z + length / 2), Colors.Platform)
	for i, zOff in ipairs({ 10, 20, 30 }) do
		local crusher = newPart(f, {
			Name = "Crusher" .. i,
			Size = Vector3.new(10, 6, 3),
			Color = Colors.Kill,
			Material = Enum.Material.Metal,
			CanCollide = false,
			Position = Vector3.new(s.X, s.Y + 0.5 + 3 + 5.5, s.Z + zOff),
		})
		addLinearMover(crusher, Vector3.new(0, 5.5, 0), 3, i * 2.1)
		table.insert(dynamicKillParts, crusher)
	end
	coin(f, Vector3.new(s.X + 3, s.Y + 3, s.Z + 15))
	lava(f, s, length, 30)
	return Vector3.new(s.X, s.Y, s.Z + length)
end

-- 10. 마지막 계단 (끝에 우승 발판)
stages[10] = function(f, s: Vector3)
	local z = s.Z
	local top = s.Y
	for i = 1, 7 do
		z += 3.5 + 2
		top = s.Y + i * 2.5
		pillar(f, "Step" .. i, 6, 4, Vector3.new(s.X + math.sin(i) * 3, top, z), i % 2 == 0 and Colors.PlatformAlt or Colors.Platform)
		z += 2
	end
	coin(f, Vector3.new(s.X + math.sin(4) * 3, s.Y + 13, s.Z + 26))
	lava(f, s, z + 4 - s.Z, 30, 6)
	return Vector3.new(s.X, top, z + 4)
end

---------------------------------------------------------------------
-- 맵 조립
---------------------------------------------------------------------
local checkpoints: { BasePart } = {}
local PAD_SIZE = Vector3.new(14, 1, 14)

local function makeCheckpoint(index: number, backEdgeTop: Vector3): (BasePart, Vector3)
	local className = index == 1 and "SpawnLocation" or "Part"
	local cp = newPart(mapFolder, {
		Name = "Checkpoint" .. index,
		Size = PAD_SIZE,
		Position = backEdgeTop + Vector3.new(0, -PAD_SIZE.Y / 2, PAD_SIZE.Z / 2),
		Color = Colors.Checkpoint,
	}, className)
	if cp:IsA("SpawnLocation") then
		cp.Duration = 0
		cp.Neutral = true
	end
	billboard(cp, index == 1 and "START" or ("STAGE " .. index), Color3.new(1, 1, 1))
	checkpoints[index] = cp
	return cp, cp.Position + Vector3.new(0, PAD_SIZE.Y / 2, PAD_SIZE.Z / 2)
end

local _, cursor = makeCheckpoint(1, Vector3.new(0, Config.BaseHeight, -7))
local winPad: BasePart

for i, buildStage in ipairs(stages) do
	local folder = Instance.new("Folder")
	folder.Name = "Stage" .. i
	folder.Parent = mapFolder
	local nextBackEdge = buildStage(folder, cursor)
	if i < #stages then
		_, cursor = makeCheckpoint(i + 1, nextBackEdge)
	else
		winPad = block(mapFolder, "WinPad", Vector3.new(18, 1, 18), nextBackEdge + Vector3.new(0, 0, 9), Colors.Gold, Enum.Material.Neon)
		billboard(winPad, "🏆 FINISH 🏆", Colors.Gold, 7)
		cursor = nextBackEdge + Vector3.new(0, 0, 18)
	end
end

local TOTAL_STAGES = #checkpoints
remote:SetAttribute("TotalStages", TOTAL_STAGES)

-- 코스 전체 아래 거대한 용암 바다 (떨어지면 아웃)
local courseLength = cursor.Z + 40
local sea = newPart(mapFolder, {
	Name = "LavaSea",
	Size = Vector3.new(400, 1, math.min(2000, courseLength + 200)),
	Position = Vector3.new(0, Config.BaseHeight - 30, courseLength / 2 - 20),
	Color = Colors.Lava,
	Material = Enum.Material.Neon,
	Transparency = 0.2,
})
makeKill(sea)

print(("[Obby] 맵 생성 완료: 체크포인트 %d개, 코인 %d개"):format(TOTAL_STAGES, coinCount))

---------------------------------------------------------------------
-- 움직이는 오브젝트 + 움직이는 킬 파트
---------------------------------------------------------------------
local overlapParams = OverlapParams.new()
overlapParams.FilterType = Enum.RaycastFilterType.Exclude
overlapParams.FilterDescendantsInstances = { mapFolder }

RunService.Heartbeat:Connect(function()
	local t = os.clock()
	for _, m in ipairs(movers) do
		if m.kind == "linear" then
			local angle = m.omega * t + m.phase
			m.part.CFrame = m.base + m.amplitude * math.sin(angle)
			-- 속도를 같이 지정해야 위에 선 캐릭터가 함께 움직임
			m.part.AssemblyLinearVelocity = m.amplitude * (m.omega * math.cos(angle))
		else
			m.part.CFrame = m.base * CFrame.Angles(0, m.speed * t, 0)
			m.part.AssemblyAngularVelocity = Vector3.new(0, m.speed, 0)
		end
	end
	for _, part in ipairs(dynamicKillParts) do
		for _, hit in ipairs(workspace:GetPartsInPart(part, overlapParams)) do
			killFromHit(hit)
		end
	end
end)

---------------------------------------------------------------------
-- 플레이어 데이터
---------------------------------------------------------------------
local store: DataStore? = nil
do
	local ok, result = pcall(function()
		return DataStoreService:GetDataStore(Config.DataStoreName)
	end)
	if ok then
		store = result
	else
		warn("[Obby] DataStore 사용 불가 (저장되지 않음):", result)
	end
end

local loaded: { [Player]: boolean } = {}

local function getStat(player: Player, name: string): IntValue?
	local ls = player:FindFirstChild("leaderstats")
	return ls and ls:FindFirstChild(name) :: IntValue?
end

local function toast(player: Player, text: string, color: Color3?)
	remote:FireClient(player, "Toast", text, color or Color3.new(1, 1, 1))
end

local function teleportToStage(player: Player)
	local stage = getStat(player, "Stage")
	local character = player.Character
	local root = character and character:FindFirstChild("HumanoidRootPart") :: BasePart?
	local cp = stage and checkpoints[math.clamp(stage.Value, 1, TOTAL_STAGES)]
	if character and root and cp then
		root.AssemblyLinearVelocity = Vector3.zero
		character:PivotTo(CFrame.new(cp.Position + Vector3.new(0, 4, 0)) * CFrame.Angles(0, math.pi, 0))
	end
end

local function startRun(player: Player)
	player:SetAttribute("RunStart", workspace:GetServerTimeNow())
end

local function saveData(player: Player)
	if not store or not loaded[player] then
		return
	end
	local stage, coins, wins = getStat(player, "Stage"), getStat(player, "Coins"), getStat(player, "Wins")
	if not (stage and coins and wins) then
		return
	end
	local data = {
		Stage = stage.Value,
		Coins = coins.Value,
		Wins = wins.Value,
		BestTime = player:GetAttribute("BestTime"),
	}
	local ok, err = pcall(function()
		(store :: DataStore):SetAsync(tostring(player.UserId), data)
	end)
	if not ok then
		warn("[Obby] 저장 실패:", player.Name, err)
	end
end

local function onPlayerAdded(player: Player)
	local leaderstats = Instance.new("Folder")
	leaderstats.Name = "leaderstats"
	for _, name in ipairs({ "Stage", "Coins", "Wins" }) do
		local v = Instance.new("IntValue")
		v.Name = name
		v.Value = name == "Stage" and 1 or 0
		v.Parent = leaderstats
	end
	leaderstats.Parent = player
	startRun(player)

	player.CharacterAdded:Connect(function(character)
		local root = character:WaitForChild("HumanoidRootPart", 10)
		if not root then
			return
		end
		task.wait() -- 기본 스폰 처리가 끝난 뒤 이동
		teleportToStage(player)
	end)

	-- 저장된 데이터 불러오기
	if store then
		local ok, data = pcall(function()
			return (store :: DataStore):GetAsync(tostring(player.UserId))
		end)
		if not player.Parent then
			return
		end
		if ok and type(data) == "table" then
			getStat(player, "Stage").Value = math.clamp(tonumber(data.Stage) or 1, 1, TOTAL_STAGES)
			getStat(player, "Coins").Value = tonumber(data.Coins) or 0
			getStat(player, "Wins").Value = tonumber(data.Wins) or 0
			player:SetAttribute("BestTime", data.BestTime)
			if player.Character then
				teleportToStage(player)
			end
		elseif not ok then
			warn("[Obby] 불러오기 실패:", player.Name, data)
		end
	end
	loaded[player] = true
end

Players.PlayerAdded:Connect(onPlayerAdded)
for _, p in ipairs(Players:GetPlayers()) do
	task.spawn(onPlayerAdded, p)
end

Players.PlayerRemoving:Connect(function(player)
	saveData(player)
	loaded[player] = nil
end)

game:BindToClose(function()
	if RunService:IsStudio() then
		task.wait(1)
	end
	for _, player in ipairs(Players:GetPlayers()) do
		task.spawn(saveData, player)
	end
	task.wait(2)
end)

-- 자동 저장 (2분마다)
task.spawn(function()
	while true do
		task.wait(120)
		for _, player in ipairs(Players:GetPlayers()) do
			task.spawn(saveData, player)
		end
	end
end)

---------------------------------------------------------------------
-- 체크포인트 / 코인 / 우승
---------------------------------------------------------------------
local function playerFromHit(hit: BasePart): Player?
	local model = hit:FindFirstAncestorOfClass("Model")
	if not model then
		return nil
	end
	local humanoid = model:FindFirstChildOfClass("Humanoid")
	if not humanoid or humanoid.Health <= 0 then
		return nil
	end
	return Players:GetPlayerFromCharacter(model)
end

for index, cp in ipairs(checkpoints) do
	cp.Touched:Connect(function(hit)
		local player = playerFromHit(hit)
		local stage = player and getStat(player, "Stage")
		if player and stage and index > stage.Value then
			stage.Value = index
			toast(player, ("✅ 스테이지 %d 도달!"):format(index), Colors.Checkpoint)
		end
	end)
end

for _, c in ipairs(CollectionService:GetTagged("ObbyCoin")) do
	local taken = false
	c.Touched:Connect(function(hit)
		if taken then
			return
		end
		local player = playerFromHit(hit)
		local coins = player and getStat(player, "Coins")
		if not coins then
			return
		end
		taken = true
		coins.Value += Config.CoinValue
		c.Transparency = 1
		task.delay(Config.CoinRespawnTime, function()
			c.Transparency = 0
			taken = false
		end)
	end)
end

local winDebounce: { [Player]: boolean } = {}
winPad.Touched:Connect(function(hit)
	local player = playerFromHit(hit)
	if not player or winDebounce[player] then
		return
	end
	local stage, coins, wins = getStat(player, "Stage"), getStat(player, "Coins"), getStat(player, "Wins")
	if not (stage and coins and wins) or stage.Value < TOTAL_STAGES then
		return
	end
	winDebounce[player] = true

	local elapsed = workspace:GetServerTimeNow() - (player:GetAttribute("RunStart") or workspace:GetServerTimeNow())
	local best = player:GetAttribute("BestTime")
	local newRecord = best == nil or elapsed < best
	if newRecord then
		player:SetAttribute("BestTime", elapsed)
	end
	wins.Value += 1
	coins.Value += Config.WinReward

	toast(player, ("🏆 완주! %.1f초 %s (+%d 코인)"):format(elapsed, newRecord and "· 신기록!" or "", Config.WinReward), Colors.Gold)
	for _, other in ipairs(Players:GetPlayers()) do
		if other ~= player then
			toast(other, ("🏆 %s 님이 %.1f초 만에 완주했습니다!"):format(player.DisplayName, elapsed), Colors.Gold)
		end
	end

	task.delay(4, function()
		if player.Parent then
			stage.Value = 1
			startRun(player)
			teleportToStage(player)
		end
		winDebounce[player] = nil
	end)
end)

---------------------------------------------------------------------
-- 클라이언트 요청 (스킵 / 처음부터)
---------------------------------------------------------------------
local requestCooldown: { [Player]: number } = {}

remote.OnServerEvent:Connect(function(player: Player, action: any)
	local now = os.clock()
	if (requestCooldown[player] or 0) > now then
		return
	end
	requestCooldown[player] = now + 1

	local stage, coins = getStat(player, "Stage"), getStat(player, "Coins")
	if not (stage and coins) then
		return
	end

	if action == "Skip" then
		if stage.Value >= TOTAL_STAGES then
			toast(player, "이미 마지막 스테이지예요!", Colors.Kill)
		elseif coins.Value < Config.SkipCost then
			toast(player, ("코인이 부족해요 (%d/%d)"):format(coins.Value, Config.SkipCost), Colors.Kill)
		else
			coins.Value -= Config.SkipCost
			stage.Value += 1
			teleportToStage(player)
			toast(player, ("⏭ 스테이지 %d 로 스킵!"):format(stage.Value), Colors.Gold)
		end
	elseif action == "Restart" then
		stage.Value = 1
		startRun(player)
		teleportToStage(player)
		toast(player, "처음부터 다시 시작!", Color3.new(1, 1, 1))
	end
end)

Players.PlayerRemoving:Connect(function(player)
	requestCooldown[player] = nil
	winDebounce[player] = nil
end)
