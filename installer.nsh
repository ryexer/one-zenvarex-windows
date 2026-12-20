!macro customInstall
  ; Refresh Windows Shell icon cache so the One Zenvarex desktop shortcut always shows icon.ico
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0x0000, i 0, i 0)'
  ; Re-create Desktop & Start Menu shortcuts pointing explicitly to the installed EXE + icon.ico
  CreateShortCut "$DESKTOP\One Zenvarex.lnk" "$INSTDIR\One Zenvarex.exe" "" "$INSTDIR\One Zenvarex.exe" 0
  CreateShortCut "$SMPROGRAMS\One Zenvarex.lnk" "$INSTDIR\One Zenvarex.exe" "" "$INSTDIR\One Zenvarex.exe" 0
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0x0000, i 0, i 0)'
!macroend
