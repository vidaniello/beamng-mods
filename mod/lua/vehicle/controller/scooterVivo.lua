-- Guida uno scooter vero (nodi e travi): equilibrio, piega, aderenza delle gomme, gas e freno. La strada la decide lib/ge cittaViva, che manda un punto da raggiungere e una velocita'.
-- Le forze si calcolano cento volte al secondo e si applicano a ogni passo della fisica, come fa playerController.lua del gioco.

local M = {}
M.type = 'auxiliary'
M.defaultOrder = 600

local min, max, abs, sqrt, atan2, sin, cos = math.min, math.max, math.abs, math.sqrt, math.atan2, math.sin, math.cos
local function limita(x, a, b) return x < a and a or (x > b and b or x) end

local nA, nP, nSu -- mozzo davanti, mozzo dietro, sterzo (in alto)
local mozzoA, mozzoP = {}, {} -- tre nodi per mozzo: la forza si divide, la velocita' si legge su tutti
local ruoteA, ruoteP = {}, {}
local massa, passo, raggioA, raggioP, baricentro = 200, 1.35, 0.28, 0.29, 0.7
local ADERENZA = 0.95
local COPPIA = 700 -- Nm con cui chi guida riesce a raddrizzare il mezzo: oltre, si cade

local stato = 'attesa' -- attesa, marcia, caduto
local meta = vec3()
local vMeta = 0
local eta = 99 -- secondi dall'ultimo ordine
local quanto = 0
local toccaA, toccaP = 0, 0
local vPrima, vPrimaOk = vec3(), false
local giroA, giroP = 0, 0
local sterzo, piega, velocita = 0, 0, 0
local botta = 0

local fA, fP, fSu = vec3(), vec3(), vec3() -- forze sui tre nodi
local attivo = false
local ex, ey, su, h, lato, latoA, avantiA, vA, vP, vS = vec3(), vec3(), vec3(), vec3(), vec3(), vec3(), vec3(), vec3(), vec3(), vec3()

local function update()
  if not attivo then return end
  for i = 1, 3 do
    obj:applyForceVector(mozzoA[i], fA)
    obj:applyForceVector(mozzoP[i], fP)
  end
  obj:applyForceVector(nSu, fSu)
end

local function cadi(forza)
  if stato == 'caduto' then return end
  stato = 'caduto'
  attivo = false
  botta = forza or 0
  electrics.values.caduto = 1
  if botta > 3.2 then beamstate.breakBreakGroup('sella') end -- botta forte: chi guida viene sbalzato
end

local function appoggiata(lista)
  for i = 1, #lista do if obj:isNodeColliding(lista[i]) then return true end end
  return false
end

-- velocita' media dei tre nodi, filtrata: le vibrazioni del telaio non devono arrivare alle gomme
local letta = vec3()
local function leggi(dove, nodi, peso)
  letta:set(obj:getNodeVelocityVector(nodi[1]))
  letta:setAdd(obj:getNodeVelocityVector(nodi[2]))
  letta:setAdd(obj:getNodeVelocityVector(nodi[3]))
  dove:set(dove.x + (letta.x / 3 - dove.x) * peso, dove.y + (letta.y / 3 - dove.y) * peso, dove.z + (letta.z / 3 - dove.z) * peso)
end

local function updateFixedStep(dt)
  if stato ~= 'marcia' then attivo = false return end
  eta = eta + dt
  quanto = quanto + dt
  ex:set(obj:getNodePosition(nA)); ey:set(obj:getNodePosition(nP))
  local filtro = vPrimaOk and 0.4 or 1
  leggi(vA, mozzoA, filtro)
  leggi(vP, mozzoP, filtro)
  letta:set(obj:getNodeVelocityVector(nSu))
  vS:set(vS.x + (letta.x - vS.x) * filtro, vS.y + (letta.y - vS.y) * filtro, 0)

  -- urto: la velocita' cambia piu' di quanto possano fare gomme e freni
  local vx, vy, vz = (vA.x + vP.x) * 0.5, (vA.y + vP.y) * 0.5, (vA.z + vP.z) * 0.5
  if vPrimaOk and quanto > 0.35 then
    local dx, dy = vx - vPrima.x, vy - vPrima.y
    local salto = sqrt(dx * dx + dy * dy)
    if salto > 1.3 then cadi(salto * 2) return end
    vPrima:set(vPrima.x + dx * 0.25, vPrima.y + dy * 0.25, 0)
  else
    vPrima:set(vx, vy, 0)
    vPrimaOk = true
  end

  -- assi: h verso di marcia, lato = destra, su = asse del mezzo
  h:set(ex.x - ey.x, ex.y - ey.y, 0)
  local lh = h:length()
  if lh < 0.4 * passo then cadi(1) return end
  h:setScaled(1 / lh)
  lato:set(h.y, -h.x, 0)
  su:set(obj:getNodePosition(nSu)); su:setSub((ex + ey) * 0.5)
  local avanti = limita(su:dot(h) / lh, -0.5, 0.5) -- quanto lo sterzo sta davanti al centro del passo
  su:setSub(h * su:dot(h))
  local lu = su:length()
  su:setScaled(1 / max(lu, 0.01))
  local angolo = atan2(su:dot(lato), su.z) -- positivo: piegato a destra
  if abs(angolo) > 1.0 or su.z < 0.3 then cadi(1) return end

  if appoggiata(ruoteA) then toccaA = 0.12 else toccaA = max(0, toccaA - dt) end
  if appoggiata(ruoteP) then toccaP = 0.12 else toccaP = max(0, toccaP - dt) end
  local gA, gP = toccaA > 0 and 1 or 0, toccaP > 0 and 1 or 0

  -- sterzo: insegue il punto davanti a se', senza chiedere piu' di quello che la piega permette
  local v = vP.x * h.x + vP.y * h.y
  velocita = v
  local p = obj:getPosition()
  local tx, ty = meta.x - (p.x + ey.x), meta.y - (p.y + ey.y)
  local d = sqrt(tx * tx + ty * ty)
  local vm = eta > 1.5 and 0 or vMeta
  local curva = 0
  if d > 0.8 then
    local e = atan2(tx * lato.x + ty * lato.y, tx * h.x + ty * h.y) -- positivo: il punto e' a destra
    curva = 2 * sin(limita(e, -1.4, 1.4)) / max(d, 2.2)
  end
  local vmin = max(abs(v), 1.2)
  curva = limita(curva, -min(0.42, 5.4 / (vmin * vmin)), min(0.42, 5.4 / (vmin * vmin)))
  sterzo = sterzo + limita(math.atan(curva * passo) - sterzo, -2.8 * dt, 2.8 * dt)
  local piegaMeta = limita(math.atan(v * v * math.tan(sterzo) / passo / 9.81), -0.62, 0.62)
  if v < 1 then piegaMeta = 0 end

  -- gomme: forza laterale che annulla lo scivolamento, fino al limite di aderenza
  local cs, ss = cos(sterzo), sin(sterzo)
  avantiA:set(h.x * cs + lato.x * ss, h.y * cs + lato.y * ss, 0)
  latoA:set(avantiA.y, -avantiA.x, 0)
  local mezzo = massa * 0.5
  local tetto = ADERENZA * mezzo * 9.81
  local scivA, scivP = vA.x * latoA.x + vA.y * latoA.y, vP.x * lato.x + vP.y * lato.y
  local k = mezzo * 9
  local yA, yP = limita(-scivA * k, -tetto, tetto) * gA, limita(-scivP * k, -tetto, tetto) * gP
  -- gas e freno
  local acc = limita((vm - v) * 2.6, -6.5, 2.6)
  if vm < 0.05 and abs(v) < 0.4 then acc = limita(-v * 12, -3, 3) end
  local spinta = acc * massa
  local xA, xP
  if spinta < 0 then xA, xP = spinta * 0.6 * gA, spinta * 0.4 * gP else xA, xP = 0, spinta * gP end
  fA:set(latoA.x * yA + h.x * xA, latoA.y * yA + h.y * xA, 0)
  fP:set(lato.x * yP + h.x * xP, lato.y * yP + h.y * xP, 0)

  -- equilibrio: una coppia fra sterzo e ruote, come il peso di chi guida
  local vr = (vS.x - vx) * lato.x + (vS.y - vy) * lato.y
  local dAng = vr / max(lu, 0.3) -- velocita' con cui piega
  local err = piegaMeta - angolo
  -- il peso tira in basso dalla parte della piega, le gomme spingono dall'altra: la coppia copre la differenza
  local coppia = limita(massa * (err * 20 - dAng * 5.5) - (massa * 9.81 * baricentro * sin(angolo) - (yA + yP) * (baricentro - raggioP) * cos(angolo)), -COPPIA, COPPIA)
  local F = coppia / max(lu, 0.3)
  fSu:set(lato.x * F, lato.y * F, 0)
  -- la reazione si divide fra le ruote in modo da non far girare il mezzo su se stesso
  fA:setAdd(lato * (-F * (0.5 + avanti)))
  fP:setAdd(lato * (-F * (0.5 - avanti)))
  fA:setScaled(1 / 3)
  fP:setScaled(1 / 3)
  piega = angolo
  attivo = true
end

local function updateGFX(dt)
  if stato ~= 'caduto' then
    giroA = (giroA + velocita / raggioA * dt * 57.29578) % 360
    giroP = (giroP + velocita / raggioP * dt * 57.29578) % 360
  end
  electrics.values.ruotaA = giroA
  electrics.values.ruotaP = giroP
  electrics.values.airspeed = abs(velocita)
end

-- ordini dal plugin
local function vai(x, y, z, v)
  meta:set(x, y, z)
  vMeta = v
  eta = 0
end

local function parti(x, y, z, v) -- subito dopo essere stato messo in strada
  stato = 'marcia'
  quanto = 0
  vPrimaOk = false
  sterzo = 0
  electrics.values.caduto = 0
  vai(x, y, z, v)
end

local function reset()
  stato = 'attesa'
  attivo = false
  quanto, sterzo, piega, velocita, botta, eta = 0, 0, 0, 0, 0, 99
  toccaA, toccaP = 0, 0
  vPrimaOk = false
  electrics.values.caduto = 0
end

local function init(dati)
  massa, passo, raggioA, raggioP, baricentro = dati.peso or massa, dati.passo or passo, dati.raggioA or raggioA, dati.raggioP or raggioP, dati.baricentro or baricentro
  ruoteA, ruoteP, mozzoA, mozzoP = {}, {}, {}, {}
  for _, n in pairs(v.data.nodes) do
    local nome = n.name
    if nome == 'fa' then nA = n.cid; mozzoA[1] = n.cid elseif nome == 'fal' then mozzoA[2] = n.cid elseif nome == 'far' then mozzoA[3] = n.cid
    elseif nome == 'ra' then nP = n.cid; mozzoP[1] = n.cid elseif nome == 'ral' then mozzoP[2] = n.cid elseif nome == 'rar' then mozzoP[3] = n.cid
    elseif nome == 'st' then nSu = n.cid
    elseif type(nome) == 'string' and nome:find('^fw%d') then ruoteA[#ruoteA + 1] = n.cid
    elseif type(nome) == 'string' and nome:find('^rw%d') then ruoteP[#ruoteP + 1] = n.cid end
  end
  reset()
  if mapmgr and mapmgr.enableTracking then mapmgr.enableTracking() end -- cosi' il traffico lo vede e lo schiva
  obj:setSleepingEnabled(false)
end

M.init = init
M.reset = reset
M.update = update
M.updateFixedStep = updateFixedStep
M.updateGFX = updateGFX
M.vai = vai
M.parti = parti
M.cadi = cadi
M.stato = function() return stato, piega, velocita, sterzo, botta end

return M
