param([string]$BaseUrl = 'http://localhost:3001/api/v1')
$ErrorActionPreference = 'Stop'
$seedFile = Join-Path $PSScriptRoot 'backend\seed-data.local.json'
$users = Get-Content -LiteralPath $seedFile -Raw -Encoding UTF8 | ConvertFrom-Json
$admin = $users | Where-Object { $_.roles -contains 'super-admin' } | Select-Object -First 1
if (-not $admin) { throw 'No super-admin account in seed-data.local.json' }
$health = Invoke-RestMethod -Uri "$BaseUrl/health"
if ($health.database -ne 'connected') { throw 'Database is not connected' }
Write-Host '[PASS] GET /health' -ForegroundColor Green
$body = @{ grantType = 'password'; email = $admin.email; password = $admin.password } | ConvertTo-Json
$login = Invoke-RestMethod -Method Post -Uri "$BaseUrl/auth/tokens" -ContentType 'application/json; charset=utf-8' -Body ([System.Text.Encoding]::UTF8.GetBytes($body))
if ($login.tokenType -ne 'Bearer' -or -not $login.accessToken) { throw 'Invalid login response' }
$headers = @{ Authorization = "Bearer $($login.accessToken)" }
Write-Host "[PASS] POST /auth/tokens | TTL: $($login.expiresIn)" -ForegroundColor Green
$me = Invoke-RestMethod -Uri "$BaseUrl/me" -Headers $headers
if ($me.permissions.Count -ne 10 -or $me.roles.code -notcontains 'super-admin') { throw 'Unexpected admin permissions' }
Write-Host "[PASS] GET /me | Permissions: $($me.permissions.Count)" -ForegroundColor Green
$list = Invoke-RestMethod -Uri "$BaseUrl/users?page=1&limit=10" -Headers $headers
if ($null -eq $list.meta -or $null -eq $list.data) { throw 'Invalid users list' }
Write-Host "[PASS] GET /users | Total: $($list.meta.totalItems)" -ForegroundColor Green
$roles = Invoke-RestMethod -Uri "$BaseUrl/roles?page=1&limit=100" -Headers $headers
$system = @($roles.data | Where-Object { $_.isSystem })
if ($system.Count -lt 4) { throw 'Missing system roles' }
Write-Host "[PASS] GET /roles | Total: $($roles.meta.totalItems)" -ForegroundColor Green
$perms = Invoke-RestMethod -Uri "$BaseUrl/permissions" -Headers $headers
if ($perms.meta.totalItems -ne 10) { throw 'Expected 10 permissions' }
Write-Host "[PASS] GET /permissions | Total: $($perms.meta.totalItems)" -ForegroundColor Green
Write-Host 'READ-ONLY SMOKE TEST PASSED (login updates lastLoginAt).' -ForegroundColor Green
