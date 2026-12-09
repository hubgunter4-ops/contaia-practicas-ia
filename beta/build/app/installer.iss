; ContaIA · Instalador de Windows (Inno Setup 6) — Fase 1.
;
; electron-builder NO tiene un target "inno": sus targets de Windows son
; nsis, nsis-web, portable, appx, msi, squirrel, 7z, zip y dir
; (docs oficiales: electron.build/configuration/win.html). Por eso el
; build es en dos pasos, desde la raíz del repo en Windows 10/11 con
; Node 24 (comando en "build:exe" de package.json y en BETA_BUILD_COMMAND
; de src/downloads/downloads.js):
;   1. npx electron-builder --config electron-builder.beta.yml --win dir
;      -> app desempaquetada en beta/build/app/dist/win-unpacked
;   2. "C:\Program Files (x86)\Inno Setup 6\ISCC.exe" beta\build\app\installer.iss
;      -> Contaia-Setup-0.1.0-beta.1.exe en beta/build/app/dist/
;
; El instalador resultante se llama igual que BETA_INSTALLER_FILENAME en
; src/downloads/downloads.js; si cambia la versión de la beta, hay que
; actualizar ambos lados a la vez.
;
; Sin firmar: Windows SmartScreen mostrará la advertencia de editor
; desconocido. El instalador lo avisa en su propia página (paso 1.5) y la
; tarjeta de Descargas dice lo mismo ("Sin firmar · beta interna, solo
; pruebas").
;
; Antes del primer build en Windows: electron-builder no instala Electron
; solo; hay que instalarlo como dependencia de desarrollo en esa máquina
; (npm install -D electron, con la versión que se verifique allí). Sin
; Electron instalado, `npx electron-builder` no arranca.

#define MyAppName "ContaIA"
#define MyAppVersion "0.1.0-beta.1"
#define MyAppExeName "ContaIA.exe"

[Setup]
AppId={{com.contaia.desktop}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppName}
DefaultDirName={autopf}\{#MyAppName}
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
OutputDir=dist
OutputBaseFilename=Contaia-Setup-0.1.0-beta.1
Compression=lzma
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=lowest
UninstallDisplayIcon={app}\{#MyAppExeName}
; La carpeta de datos NO se borra al desinstalar: son los datos del
; usuario (paso 1.4). Tampoco se borra el puntero DataPath, para que una
; reinstalación siga proponiendo la ruta anterior (paso 1.3).

[Languages]
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"

[Files]
Source: "dist\win-unpacked\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Dirs]
Name: "{code:GetDataPath}"; Flags: uninsneveruninstall

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Tasks: desktopicon

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Registry]
; La elección de la carpeta de datos, fuera de los datos (paso 1.3).
; Se conserva al desinstalar para proponerla en la siguiente instalación.
Root: HKCU; Subkey: "Software\ContaIA"; ValueType: string; ValueName: "DataPath"; ValueData: "{code:GetDataPath}"; Flags: uninsdeletekeyifempty

[Code]
var
  DataPathPage: TInputDirWizardPage;

function GetDataPath(Param: String): String;
begin
  Result := DataPathPage.Values[0];
end;

function GetPreviousDataPath(): String;
var
  Previous: String;
begin
  Result := '';
  if RegQueryStringValue(HKEY_CURRENT_USER, 'Software\ContaIA', 'DataPath', Previous) then
    Result := Previous;
end;

function IsForbiddenDataPath(Path: String): Boolean;
var
  Normalised: String;
begin
  Normalised := Lowercase(Trim(Path));
  Result := (Normalised = 'c:\') or (Normalised = 'c:') or
    (Pos('c:\program files', Normalised) = 1) or
    (Pos('c:\windows', Normalised) = 1);
end;

function IsWritableDir(Path: String): Boolean;
var
  TestFile: String;
begin
  Result := False;
  if not DirExists(Path) then
    Exit;
  TestFile := AddBackslash(Path) + '.contaia-write-test';
  Result := SaveStringToFile(TestFile, 'test', False);
  if Result then
    DeleteFile(TestFile);
end;

procedure InitializeWizard;
var
  Previous: String;
  UnsignedPage: TOutputMsgWizardPage;
begin
  { Paso 1.5 — aviso de beta sin firmar, antes de instalar. SmartScreen
    mostrará su propia advertencia de editor desconocido al ejecutar el
    instalador; esto es esperado en la beta interna. }
  UnsignedPage := CreateOutputMsgPage(wpWelcome,
    'Beta sin firmar', 'Sin firmar · beta interna, solo pruebas',
    'Este instalador es una beta interna de ContaIA sin firmar. '
    + 'Windows SmartScreen mostrará una advertencia de editor desconocido '
    + 'al ejecutarlo: es lo esperado. Instálalo solo en el equipo de pruebas, '
    + 'con el archivo obtenido desde ContaIA.');

  { Paso 1.1 — pantalla "Carpeta de datos" con Examinar. La carpeta por
    defecto es %APPDATA%\ContaIA\; el usuario puede cambiarla, por ejemplo
    a D:\ContaIA-Data. Si la carpeta ya tiene datos de ContaIA, se
    reutiliza (paso 1.4): el instalador nunca borra ni sobrescribe datos. }
  DataPathPage := CreateInputDirPage(wpSelectDir,
    'Carpeta de datos', '¿Dónde guarda ContaIA tus datos?',
    'Elige la carpeta donde ContaIA guardará tus bases de datos (una por RFC) '
    + 'y tus XML. Si ya tienes datos de ContaIA en una carpeta, elige esa misma '
    + 'carpeta: se reutiliza, no se borra.',
    False, '');
  DataPathPage.Add('');

  { Paso 1.3 — al reinstalar se propone la ruta anterior como defecto. }
  Previous := GetPreviousDataPath();
  if Previous <> '' then
    DataPathPage.Values[0] := Previous
  else
    DataPathPage.Values[0] := ExpandConstant('{userappdata}\ContaIA');
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var
  Path: String;
begin
  Result := True;
  if CurPageID = DataPathPage.ID then
  begin
    Path := Trim(DataPathPage.Values[0]);
    { Paso 1.2 — validar la ruta elegida antes de instalar. }
    if Path = '' then
    begin
      MsgBox('Elige una carpeta de datos para continuar.', mbError, MB_OK);
      Result := False;
      Exit;
    end;
    if IsForbiddenDataPath(Path) then
    begin
      MsgBox('Esa carpeta no se puede usar para los datos: elige una carpeta fuera de '
        + 'Program Files, Windows y la raíz de C:\ (por ejemplo, la carpeta por defecto).',
        mbError, MB_OK);
      Result := False;
      Exit;
    end;
    if DirExists(Path) then
    begin
      if not IsWritableDir(Path) then
      begin
        MsgBox('No se puede escribir en esa carpeta. Elige otra con permiso de escritura.',
          mbError, MB_OK);
        Result := False;
        Exit;
      end;
    end;
    { Si la carpeta no existe, Inno Setup la crea; la comprobación de
      escritura se hace en el primer arranque, al crear la base. }
  end;
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  PointerPath: String;
  PointerJson: String;
  EscapedPath: String;
begin
  if CurStep = ssPostInstall then
  begin
    { Paso 1.3 — puntero config.json en %APPDATA%\ContaIA\config.json.
      El .exe lo lee en cada arranque para encontrar la carpeta de datos
      elegida, aunque esté en otro disco. }
    EscapedPath := GetDataPath('');
    { StringChangeEx exige 4 parámetros (S, FromStr, ToStr, SupportDBCS).
      Sin el 4.º, ISCC 6.7.1 aborta con Invalid number of parameters
      (ejecución #4 del workflow, paso 9). SupportDBCS=True: el
      reemplazo respeta caracteres DBCS de la ruta. }
    StringChangeEx(EscapedPath, '\', '\\', True);
    PointerJson := '{"dataPath": "' + EscapedPath + '"}' + #13#10;
    PointerPath := ExpandConstant('{userappdata}\ContaIA\config.json');
    ForceDirectories(ExpandConstant('{userappdata}\ContaIA'));
    SaveStringToFile(PointerPath, PointerJson, False);
  end;
end;
