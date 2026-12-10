param(
    [string]$method,
    [string]$params = "{}"
)

$webhook = (Get-Content .env | Where-Object { $_ -match "BITRIX_WEBHOOK=" }) -replace "BITRIX_WEBHOOK=", ""
$webhook = $webhook.TrimEnd('/')
$url = "$webhook/$method.json"

try {
    $response = Invoke-RestMethod -Uri $url -Method POST -Body $params -ContentType "application/json"
    
    if ($response.error) {
        Write-Host "❌ Ошибка Битрикс: $($response.error) - $($response.error_description)" -ForegroundColor Red
    } else {
        $response.result | ConvertTo-Json -Depth 10
    }
} catch {
    Write-Host "❌ Ошибка запроса: $_" -ForegroundColor Red
}

Start-Sleep -Milliseconds 500  # Пауза между запросами