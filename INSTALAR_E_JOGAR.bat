@echo off
setlocal EnableExtensions
chcp 65001 >nul 2>nul
title MATINTA - O ASSOBIO DA VILA
cd /d "%~dp0"
if errorlevel 1 (
  echo Nao foi possivel entrar na pasta do jogo.
  goto :fim
)

echo ==============================================================
echo    MATINTA: O ASSOBIO DA VILA  -  instalar e jogar
echo ==============================================================
echo.
echo Pasta do jogo: "%CD%"
echo.

rem ---------------------------------------------------------------
rem  1) Verifica Node.js e npm
rem ---------------------------------------------------------------
where node >nul 2>nul
if errorlevel 1 goto :sem_node
where npm >nul 2>nul
if errorlevel 1 goto :sem_node

for /f "delims=" %%v in ('node -v') do set "NODE_V=%%v"
for /f "tokens=1 delims=." %%a in ("%NODE_V:~1%") do set "NODE_MAJOR=%%a"
echo Node.js encontrado: %NODE_V%
if %NODE_MAJOR% LSS 18 goto :node_antigo
echo.

rem ---------------------------------------------------------------
rem  2) Instala dependencias, compila e inicia
rem ---------------------------------------------------------------
echo [1/3] Instalando dependencias (na primeira vez pode levar alguns minutos)...
call npm install --no-audit --no-fund
if errorlevel 1 goto :erro_install
echo.

echo [2/3] Compilando o jogo...
call npm run build
if errorlevel 1 goto :erro_build
echo.

echo [3/3] Iniciando o servidor do jogo...
echo       O navegador vai abrir sozinho. Se o Windows perguntar sobre o
echo       Firewall, clique em "Permitir acesso" para jogar com amigos na
echo       mesma rede. NAO feche esta janela enquanto estiver jogando.
echo.
set "OPEN_BROWSER=1"
call npm run start
echo.
echo O servidor foi encerrado.
goto :fim

:sem_node
echo.
echo [ERRO] O Node.js nao foi encontrado neste computador.
echo.
echo  Como instalar:
echo    1. Acesse  https://nodejs.org
echo    2. Baixe a versao "LTS" (recomendada) e instale (Avancar ate Concluir).
echo    3. FECHE esta janela e de duplo clique em INSTALAR_E_JOGAR.bat de novo.
echo.
choice /c SN /m "Abrir o site do Node.js agora"
if errorlevel 2 goto :fim
start "" "https://nodejs.org/pt/download"
goto :fim

:node_antigo
echo.
echo [ERRO] Sua versao do Node.js (%NODE_V%) e antiga. O jogo precisa do Node 18 ou mais novo.
echo        Instale a versao LTS em https://nodejs.org e execute este arquivo de novo.
goto :fim

:erro_install
echo.
echo [ERRO] Falha ao instalar as dependencias (npm install).
echo  - Verifique sua conexao com a internet.
echo  - Se o antivirus bloqueou, tente de novo ou apague a pasta "node_modules".
goto :fim

:erro_build
echo.
echo [ERRO] Falha ao compilar o jogo (npm run build).
echo  - Apague a pasta "node_modules" e execute este arquivo de novo.
goto :fim

:fim
echo.
pause
endlocal
