# Roda a migração inteira do Corre+ pela API do Supabase (sem SQL Editor).
#   Antigo: eoowbybfrbmjxcjfniuu  ->  Novo: gchvpknsxvxozbfmsplf
# Precisa de um token pessoal (supabase.com/dashboard/account/tokens) salvo em
#   %USERPROFILE%\.supabase-pat   (o token nunca é impresso)
# Uso: powershell -ExecutionPolicy Bypass -File supabase\migracao\migrar.ps1 [-Ate 6]
param([int]$Ate = 6)

$ErrorActionPreference = 'Stop'
$antigo = 'eoowbybfrbmjxcjfniuu'
$novo   = 'gchvpknsxvxozbfmsplf'
$pasta  = $PSScriptRoot
$saida  = Join-Path $pasta 'saida'
New-Item -ItemType Directory -Force $saida | Out-Null

$arqToken = Join-Path $env:USERPROFILE '.supabase-pat'
if (-not (Test-Path $arqToken)) { throw "Falta o token em $arqToken" }
$token = (Get-Content $arqToken -Raw).Trim()
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

function Invoke-Sql([string]$ref, [string]$sql, [string]$nome) {
  Write-Host "==> $nome ($ref)"
  $corpo = [Text.Encoding]::UTF8.GetBytes((@{ query = $sql } | ConvertTo-Json -Depth 3 -Compress))
  try {
    $r = Invoke-WebRequest -UseBasicParsing -Method Post `
      -Uri "https://api.supabase.com/v1/projects/$ref/database/query" `
      -Headers @{ Authorization = "Bearer $token" } -ContentType 'application/json; charset=utf-8' -Body $corpo
  } catch {
    $msg = $_.ErrorDetails.Message
    if (-not $msg -and $_.Exception.Response) {
      $msg = (New-Object IO.StreamReader($_.Exception.Response.GetResponseStream())).ReadToEnd()
    }
    throw "Falhou em '$nome': $msg"
  }
  $texto = [Text.Encoding]::UTF8.GetString($r.RawContentStream.ToArray())
  [IO.File]::WriteAllText((Join-Path $saida "$nome.json"), $texto, (New-Object Text.UTF8Encoding $false))
  $ser = New-Object Web.Script.Serialization.JavaScriptSerializer
  $ser.MaxJsonLength = [int]::MaxValue
  return ,$ser.DeserializeObject($texto)
}
Add-Type -AssemblyName System.Web.Extensions

function Read-Sql([string]$arq) { [IO.File]::ReadAllText((Join-Path $pasta $arq), [Text.Encoding]::UTF8) }

# 1) gerar estrutura no antigo
$r1 = Invoke-Sql $antigo (Read-Sql '1_antigo_gerar_estrutura.sql') '1_estrutura_gerada'
$estrutura = $r1[0]['sql']
[IO.File]::WriteAllText((Join-Path $saida 'estrutura.sql'), $estrutura, (New-Object Text.UTF8Encoding $false))
if ($estrutura -match '-- 0 tabelas') { throw 'O projeto antigo devolveu 0 tabelas corre_*: confira o token/projeto.' }
if ($Ate -le 1) { return }

# 2) aplicar estrutura no novo
Invoke-Sql $novo $estrutura '2_estrutura_aplicada' | Out-Null
if ($Ate -le 2) { return }

# 3) função de importação no novo
Invoke-Sql $novo (Read-Sql '3_novo_funcao_importar.sql') '3_funcao_importar' | Out-Null
if ($Ate -le 3) { return }

# 4) gerar dados no antigo
$r4 = Invoke-Sql $antigo (Read-Sql '4_antigo_gerar_dados.sql') '4_dados_gerados'
$dados = $r4[0]['sql']
Write-Host ("    resumo: " + $r4[0]['resumo'])
[IO.File]::WriteAllText((Join-Path $saida 'dados.sql'), $dados, (New-Object Text.UTF8Encoding $false))
if ($Ate -le 4) { return }

# 5) importar no novo
$r5 = Invoke-Sql $novo $dados '5_dados_importados'
$r5 | ForEach-Object { Write-Host ("    {0}: {1}" -f $_['tabela'], $_['linhas']) }
if ($Ate -le 5) { return }

# 6) conferir os dois
$conf = Read-Sql '6_conferir.sql'
$a = Invoke-Sql $antigo $conf '6_conferir_antigo'
$n = Invoke-Sql $novo   $conf '6_conferir_novo'
$mapaN = @{}; $n | ForEach-Object { $mapaN[$_['item']] = $_['quantidade'] }
$diferencas = 0
foreach ($l in $a) {
  $vn = $mapaN[$l['item']]
  $ok = "$vn" -eq "$($l['quantidade'])"
  if (-not $ok) { $diferencas++ }
  Write-Host ("    {0} {1}: antigo={2} novo={3}" -f ($(if ($ok) {'OK '} else {'DIF'})), $l['item'], $l['quantidade'], $vn)
}
Write-Host "==> Terminou. Diferenças: $diferencas. Arquivos em $saida"
