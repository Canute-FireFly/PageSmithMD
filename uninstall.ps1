# Removes PageSmithMD, its registry entries and shortcuts (current user).
$ErrorActionPreference = 'SilentlyContinue'
Get-Process -Name 'PageSmithMD' | Stop-Process -Force
Remove-Item (Join-Path $env:LOCALAPPDATA 'Programs\PageSmithMD') -Recurse -Force
Remove-Item (Join-Path ([Environment]::GetFolderPath('Programs')) 'PageSmithMD.lnk') -Force
Remove-Item (Join-Path ([Environment]::GetFolderPath('Desktop')) 'PageSmithMD.lnk') -Force
$cls = 'HKCU:\Software\Classes'
Remove-Item "$cls\PageSmithMD.md" -Recurse -Force
Remove-Item "$cls\Applications\PageSmithMD.exe" -Recurse -Force
Remove-Item 'HKCU:\Software\PageSmithMD' -Recurse -Force
Remove-ItemProperty 'HKCU:\Software\RegisteredApplications' -Name 'PageSmithMD'
foreach ($ext in '.md', '.markdown', '.mdown', '.mkd') {
    Remove-ItemProperty "$cls\$ext\OpenWithProgids" -Name 'PageSmithMD.md'
}
Remove-Item "$cls\.md\ShellNew" -Recurse -Force
if ((Get-ItemProperty "$cls\.md").'(default)' -eq 'PageSmithMD.md') {
    Remove-ItemProperty "$cls\.md" -Name '(default)'
}
Add-Type -Namespace Win32 -Name Shell -MemberDefinition '[DllImport("shell32.dll")] public static extern void SHChangeNotify(int e, int f, IntPtr a, IntPtr b);'
[Win32.Shell]::SHChangeNotify(0x08000000, 0, [IntPtr]::Zero, [IntPtr]::Zero)
Write-Host 'Uninstalled.'
