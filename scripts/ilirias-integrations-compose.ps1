function Get-IntegrationsComposeArgs([string]$ProjectRoot) {
    $files = @()
    if ($env:COMPOSE_FILE) {
        foreach ($entry in $env:COMPOSE_FILE.Split([IO.Path]::PathSeparator)) {
            if ($entry) {
                $files += $(if ([IO.Path]::IsPathRooted($entry)) { $entry } else { Join-Path $ProjectRoot $entry })
            }
        }
    } else {
        $base = @('compose.yaml', 'compose.yml', 'docker-compose.yaml', 'docker-compose.yml') |
            Where-Object { Test-Path -LiteralPath (Join-Path $ProjectRoot $_) } |
            Select-Object -First 1
        if (-not $base) { throw 'Compose configuration was not found.' }
        $files += Join-Path $ProjectRoot $base
        $overrides = if ($base.StartsWith('docker-compose')) {
            @('docker-compose.override.yml', 'docker-compose.override.yaml')
        } else {
            @('compose.override.yaml', 'compose.override.yml')
        }
        $existingOverride = $overrides |
            Where-Object { Test-Path -LiteralPath (Join-Path $ProjectRoot $_) } |
            Select-Object -First 1
        if ($existingOverride) { $files += Join-Path $ProjectRoot $existingOverride }
    }
    $files += Join-Path $ProjectRoot 'integrations.compose.yml'
    foreach ($file in $files) {
        if (-not (Test-Path -LiteralPath $file)) { throw "Compose file was not found: $file" }
        '-f'
        $file
    }
}
