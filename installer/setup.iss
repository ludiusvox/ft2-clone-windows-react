; Vox Tracker on FT2 — Windows installer (Inno Setup 6)
; Build:  iscc installer\setup.iss   (or: npm run installer)
; Output: installer\output\VoxTrackerOnFT2-Setup-<version>.exe

#define MyAppName "Vox Tracker on FT2"
#define MyAppVersion "0.1.0"
#define MyAppPublisher "Aaron Linder (LudiusVox)"
#define MyAppExeName "vox-tracker-on-ft2.exe"
[Setup]
; NOTE: the {{ escape must be inline here — Inno's preprocessor mangles {{#Var} forms.
AppId={{0260a600-e6dd-4d02-b639-368a3a7ca93f}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={autopf}\{#MyAppName}
DisableProgramGroupPage=yes
LicenseFile=..\LICENSE
OutputDir=output
OutputBaseFilename=VoxTrackerOnFT2-Setup-{#MyAppVersion}
SetupIconFile=..\src-tauri\icons\icon.ico
UninstallDisplayName={#MyAppName}
UninstallFilesDir={app}
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
RestartApplications=no

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
; The app exe and its runtime dependency (vendored SDL2 2.32.10 x64).
; build.rs copies SDL2.dll next to the exe; both ship side by side.
Source: "..\src-tauri\target\release\{#MyAppExeName}"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\src-tauri\target\release\SDL2.dll"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\LICENSE"; DestDir: "{app}"; DestName: "LICENSE.txt"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "Launch Vox Tracker on FT2"; Flags: nowait postinstall skipifsilent