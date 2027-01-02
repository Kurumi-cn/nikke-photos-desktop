$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$engineRoot = Join-Path $projectRoot 'tools/damage-simulator'
$downloadRoot = Join-Path $projectRoot '.cache/damage-simulator'
$engineCommit = 'bb6631eb2bd67bfe6ddf11b62770ab418a2f884a'
$engineUrl = "https://codeload.github.com/Jgaram/nikke-calc/zip/$engineCommit"
$pythonUrl = 'https://www.python.org/ftp/python/3.12.10/python-3.12.10-embed-amd64.zip'
New-Item -ItemType Directory -Path $downloadRoot -Force | Out-Null
New-Item -ItemType Directory -Path $engineRoot -Force | Out-Null
$sources = @(
    @{ Name = 'engine'; Url = $engineUrl; Zip = 'engine-bb6631e.zip'; ExpectedSha256 = 'c1ae29808f370c04972a528f1466c818b70349630578dfde661992dc48d7be4a' },
    @{ Name = 'python'; Url = $pythonUrl; Zip = 'python-3.12.10-embed-amd64.zip'; ExpectedSha256 = '4acbed6dd1c744b0376e3b1cf57ce906f9dc9e95e68824584c8099a63025a3c3' }
)
foreach ($source in $sources) {
    $downloadPath = Join-Path $downloadRoot $source.Zip
    if (!(Test-Path -LiteralPath $downloadPath)) {
        Invoke-WebRequest -Uri $source.Url -OutFile $downloadPath -TimeoutSec 180
    }
    $source.Sha256 = (Get-FileHash -LiteralPath $downloadPath -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($source.Sha256 -ne $source.ExpectedSha256) { throw ('下载文件校验失败：' + $source.Name) }
}
$vendorPath = Join-Path $engineRoot 'vendor'
$expectedFiles = (Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $engineRoot 'vendor-hashes.json') | ConvertFrom-Json).PSObject.Properties.Name
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [IO.Compression.ZipFile]::OpenRead((Join-Path $downloadRoot $sources[0].Zip))
try {
    foreach ($name in $expectedFiles) {
        $destination = Join-Path $vendorPath $name
        if (Test-Path -LiteralPath $destination -PathType Leaf) { continue }
        $entry = $archive.GetEntry("nikke-calc-$engineCommit/$name")
        if (!$entry) { throw "固定上游归档缺少文件：$name" }
        [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($destination))
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $destination)
    }
} finally { $archive.Dispose() }
$pythonPath = Join-Path $engineRoot 'python'
if (!(Test-Path -LiteralPath (Join-Path $pythonPath 'python.exe'))) {
    Expand-Archive -LiteralPath (Join-Path $downloadRoot $sources[1].Zip) -DestinationPath $pythonPath -Force
}
$pythonPathFile = Join-Path $pythonPath 'python312._pth'
$pythonPaths = Get-Content -LiteralPath $pythonPathFile
if ($pythonPaths -notcontains '../vendor') { Add-Content -LiteralPath $pythonPathFile -Value '../vendor' -Encoding ascii }
[ordered]@{
    repo = 'Jgaram/nikke-calc'; commit = $engineCommit; schemaVersion = 2
    pythonVersion = '3.12.10'; sources = $sources
} | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $engineRoot 'provenance.json') -Encoding utf8
Write-Output '固定版本引擎与独立 Python 已就绪。'
& node (Join-Path $PSScriptRoot 'prepare-damage-catalog.mjs')
if ($LASTEXITCODE -ne 0) { throw '角色目录准备失败' }
