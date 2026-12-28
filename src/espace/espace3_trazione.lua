-- Controllo di trazione della Espace da corsa: confronta le ruote motrici con quelle libere e chiude il gas quanto basta.
-- Il gioco lo trova in vehicles/espace3/lua/controller perche' la cartella del veicolo ha la precedenza.
local M = {}
M.type = "auxiliary"
M.relevantDevice = "mainEngine"
M.defaultOrder = 70

local max, min, abs = math.max, math.min, math.abs

local motore, motrici, libere
local fattore = 1
local scorrimentoBase, scorrimentoRelativo, ampiezza, minimo = 2, 0.12, 5, 0.06
local attivo = false

local function velocita(gruppo) -- media in m/s, positiva in avanti
  local somma = 0
  for i = 1, #gruppo do
    local r = gruppo[i]
    somma = somma + (r.angularVelocity or 0) * r.wheelDir * r.radius
  end
  return #gruppo > 0 and somma / #gruppo or 0
end

local function updateFixedStep(dt)
  if not motore then
    return
  end
  local v = max(abs(velocita(libere)), 0)
  local eccesso = velocita(motrici) - v - max(scorrimentoBase, v * scorrimentoRelativo)
  local voluto = max(minimo, min(1, 1 - eccesso / ampiezza))
  if voluto < fattore then
    fattore = max(voluto, fattore - 14 * dt) -- chiude in fretta
  else
    fattore = min(voluto, fattore + 3.5 * dt) -- riapre con calma
  end
  motore.throttleFactor = fattore
  attivo = fattore < 0.97
end

local function updateGFX(dt)
  electrics.values.tcs = attivo and 1 or 0
  electrics.values.tcsActive = attivo
end

local function reset()
  fattore = 1
  attivo = false
  if motore then
    motore.throttleFactor = 1
  end
end

local function init(jbeamData)
  scorrimentoBase = jbeamData.slipBase or scorrimentoBase
  scorrimentoRelativo = jbeamData.slipRatio or scorrimentoRelativo
  ampiezza = jbeamData.slipRange or ampiezza
  motore = powertrain.getDevice("mainEngine")
  motrici, libere = {}, {}
  for _, r in pairs(wheels.wheels) do
    table.insert(string.sub(r.name, 1, 1) == "R" and motrici or libere, r)
  end
  reset()
end

M.init = init
M.reset = reset
M.updateFixedStep = updateFixedStep
M.updateGFX = updateGFX

return M
