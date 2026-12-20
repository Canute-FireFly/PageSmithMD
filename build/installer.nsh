; Extra steps for the PageSmithMD installer. electron-builder picks up build/installer.nsh on its own.
; Adds "New > Markdown document" to the Explorer right-click menu: Windows creates an empty .md file there.
; The name in the menu is the .md file type's name ("Markdown document", from fileAssociations in package.json).

!macro customInstall
  WriteRegStr SHCTX "Software\Classes\.md\ShellNew" "NullFile" ""
  ; Tell Explorer the file types changed (SHCNE_ASSOCCHANGED)
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro customUnInstall
  DeleteRegKey SHCTX "Software\Classes\.md\ShellNew"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
