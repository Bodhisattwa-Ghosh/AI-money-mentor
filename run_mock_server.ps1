$base = Split-Path $MyInvocation.MyCommand.Path -Parent
Set-Location $base
$env:PYTHONUNBUFFERED = "1"
& ".\python-embed\python.exe" "backend\mock_server.py"
