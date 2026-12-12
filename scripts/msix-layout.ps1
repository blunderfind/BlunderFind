# Builds the folder of the TEST MSIX package (release\msix-layout): the portable build plus an AppxManifest.xml and logos.
# Run "npm run package" first. This test needs no Windows SDK and no certificate: with Developer Mode on, Windows
# registers the app straight from the folder:   Add-AppxPackage -Register release\msix-layout\AppxManifest.xml
# To remove it:                                  Get-AppxPackage BlunderFind.Teste | Remove-AppxPackage
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$raiz = Split-Path $PSScriptRoot -Parent
$portatil = Join-Path $raiz 'release\BlunderFind-portable'
$saida = Join-Path $raiz 'release\msix-layout'
if (-not (Test-Path (Join-Path $portatil 'BlunderFind.exe'))) { throw 'Rode "npm run package" antes.' }
if (Test-Path $saida) { Remove-Item $saida -Recurse -Force }
Copy-Item $portatil $saida -Recurse
# inside a package the program folder is read-only: the data goes to the user's data folder, never beside the program
Remove-Item (Join-Path $saida 'portable.txt') -Force

New-Item -ItemType Directory (Join-Path $saida 'Assets') | Out-Null
$origem = [System.Drawing.Image]::FromFile((Join-Path $raiz 'assets\icone.png'))
foreach ($logo in @{ nome = 'StoreLogo'; lado = 50 }, @{ nome = 'Square44x44Logo'; lado = 44 }, @{ nome = 'Square150x150Logo'; lado = 150 }) {
    $bmp = New-Object System.Drawing.Bitmap $logo.lado, $logo.lado
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.DrawImage($origem, 0, 0, $logo.lado, $logo.lado)
    $g.Dispose()
    $bmp.Save((Join-Path $saida "Assets\$($logo.nome).png"), [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
}
$origem.Dispose()

$versao = (Get-Content (Join-Path $raiz 'package.json') -Raw | ConvertFrom-Json).version + '.0'
$manifesto = @"
<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
         xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
         xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
         IgnorableNamespaces="uap rescap">
  <Identity Name="BlunderFind.Teste" Publisher="CN=BlunderFindTeste" Version="$versao" ProcessorArchitecture="x64" />
  <Properties>
    <DisplayName>BlunderFind (teste)</DisplayName>
    <PublisherDisplayName>BlunderFind</PublisherDisplayName>
    <Logo>Assets\StoreLogo.png</Logo>
  </Properties>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.17763.0" MaxVersionTested="10.0.26100.0" />
  </Dependencies>
  <Resources>
    <Resource Language="pt-BR" />
    <Resource Language="en-US" />
  </Resources>
  <Applications>
    <Application Id="BlunderFind" Executable="BlunderFind.exe" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements DisplayName="BlunderFind (teste)" Description="BlunderFind" BackgroundColor="transparent"
                          Square150x150Logo="Assets\Square150x150Logo.png" Square44x44Logo="Assets\Square44x44Logo.png" />
    </Application>
  </Applications>
  <Capabilities>
    <rescap:Capability Name="runFullTrust" />
  </Capabilities>
</Package>
"@
Set-Content -Path (Join-Path $saida 'AppxManifest.xml') -Value $manifesto -Encoding utf8
[xml](Get-Content (Join-Path $saida 'AppxManifest.xml') -Raw) | Out-Null
"Pronto: $saida (versao $versao)"
