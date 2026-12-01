@echo off
setlocal EnableExtensions
chcp 65001 >nul 2>nul
title MATINTA - Enviar para o GitHub
cd /d "%~dp0"
if errorlevel 1 (
  echo Nao foi possivel entrar na pasta do jogo.
  goto :fim
)

set "REPO_URL=https://github.com/nillira/Matinta_game.git"
set "REPO_WEB=https://github.com/nillira/Matinta_game"
set "BRANCH=main"

echo ==============================================================
echo    MATINTA: O ASSOBIO DA VILA  -  enviar para o GitHub
echo ==============================================================
echo.
echo Pasta do jogo : "%CD%"
echo Repositorio   : %REPO_WEB%
echo.

rem ---------------------------------------------------------------
rem  1) Verifica o Git
rem ---------------------------------------------------------------
where git >nul 2>nul
if errorlevel 1 goto :sem_git
for /f "delims=" %%v in ('git --version') do echo Git encontrado: %%v
echo.

rem ---------------------------------------------------------------
rem  2) Repositorio local
rem ---------------------------------------------------------------
if exist ".git" goto :repo_ok
echo [1/5] Criando o repositorio local...
git init >nul
if errorlevel 1 goto :erro_git
git symbolic-ref HEAD refs/heads/%BRANCH% >nul 2>nul
:repo_ok

rem ---------------------------------------------------------------
rem  3) Identidade (so pergunta se o Git ainda nao conhece voce)
rem ---------------------------------------------------------------
set "GN="
set "GE="
for /f "delims=" %%a in ('git config user.name 2^>nul') do set "GN=%%a"
for /f "delims=" %%a in ('git config user.email 2^>nul') do set "GE=%%a"
if not "%GN%"=="" goto :tem_nome
echo [2/5] O Git precisa saber quem esta enviando.
set /p "GN=Seu nome (Enter = Nilton Lira Ramos): "
if "%GN%"=="" set "GN=Nilton Lira Ramos"
set "GN=%GN:"=%"
git config user.name "%GN%"
:tem_nome
if not "%GE%"=="" goto :tem_email
set /p "GE=E-mail da sua conta GitHub (Enter = nillira@users.noreply.github.com): "
if "%GE%"=="" set "GE=nillira@users.noreply.github.com"
set "GE=%GE:"=%"
git config user.email "%GE%"
:tem_email

rem ---------------------------------------------------------------
rem  4) Endereco do GitHub (remote "origin")
rem ---------------------------------------------------------------
echo [2/5] Conferindo o endereco do GitHub...
set "CUR="
for /f "delims=" %%a in ('git remote get-url origin 2^>nul') do set "CUR=%%a"
if "%CUR%"=="" goto :add_remote
if /i "%CUR%"=="%REPO_URL%" goto :remote_ok
git remote set-url origin "%REPO_URL%"
goto :remote_ok
:add_remote
git remote add origin "%REPO_URL%"
:remote_ok
echo       origin = %REPO_URL%
echo.

rem ---------------------------------------------------------------
rem  5) Salva (commit) as alteracoes
rem ---------------------------------------------------------------
echo [3/5] Preparando os arquivos (node_modules e dist ficam de fora)...
git add -A
if errorlevel 1 goto :erro_git

git diff --cached --quiet
if not errorlevel 1 goto :sem_mudancas

echo [4/5] Salvando a versao...
set "MSG="
set /p "MSG=Descricao desta versao (Enter = automatica): "
if "%MSG%"=="" goto :msg_auto
set "MSG=%MSG:"='%"
goto :commit
:msg_auto
git rev-parse --verify HEAD >nul 2>nul
if errorlevel 1 goto :msg_inicial
set "MSG=Atualizacao %DATE% %TIME%"
goto :commit
:msg_inicial
set "MSG=Matinta - O Assobio da Vila: versao inicial"
:commit
git commit -m "%MSG%"
if errorlevel 1 goto :erro_git
goto :push

:sem_mudancas
echo [4/5] Nenhuma alteracao nova para salvar. Vou enviar o que ja foi salvo.

rem ---------------------------------------------------------------
rem  6) Envia
rem ---------------------------------------------------------------
:push
echo.
echo [5/5] Enviando para o GitHub...
echo       Se abrir uma janela de login, entre com a conta "nillira".
echo.
git branch -M %BRANCH% >nul 2>nul
git push -u origin %BRANCH%
if not errorlevel 1 goto :sucesso

echo.
echo ==============================================================
echo  O envio nao funcionou. Causas mais comuns:
echo   - Login nao concluido (feche e rode de novo; se pedir senha,
echo     use um Personal Access Token, nao a senha da conta).
echo   - O repositorio ainda nao existe em %REPO_WEB%
echo     (crie em https://github.com/new com o nome Matinta_game).
echo   - O repositorio ja tem arquivos que esta pasta nao tem
echo     (por exemplo um README criado pelo GitHub).
echo ==============================================================
echo.
echo  [1] Mesclar com o que ja existe no GitHub e tentar de novo (seguro)
echo  [2] Substituir o conteudo do GitHub por esta pasta (APAGA o que estiver la)
echo  [3] Sair
echo.
choice /c 123 /n /m "Escolha 1, 2 ou 3: "
if errorlevel 3 goto :fim
if errorlevel 2 goto :forcar
goto :mesclar

:mesclar
echo.
echo Mesclando com o GitHub (em conflito de arquivo, vale o desta pasta)...
git pull --no-rebase --allow-unrelated-histories --no-edit -X ours origin %BRANCH%
if errorlevel 1 goto :erro_mesclar
git push -u origin %BRANCH%
if errorlevel 1 goto :erro_push
goto :sucesso

:forcar
echo.
echo ATENCAO: isto apaga do GitHub tudo o que nao estiver nesta pasta.
set "OK="
set /p "OK=Digite SIM para confirmar: "
if /i not "%OK%"=="SIM" (
  echo Cancelado. Nada foi apagado.
  goto :fim
)
git push -u origin %BRANCH% --force
if errorlevel 1 goto :erro_push
goto :sucesso

:sucesso
echo.
echo ==============================================================
echo  PRONTO! O jogo foi enviado para o GitHub:
echo    %REPO_WEB%
echo.
echo  Proximo passo: importar este repositorio na Vercel
echo  (veja a secao "Publicar na internet" do README.md).
echo ==============================================================
goto :fim

:sem_git
echo.
echo [ERRO] O Git nao foi encontrado neste computador.
echo.
echo  Como instalar: baixe em https://git-scm.com/download/win
echo  (instale com as opcoes padrao), feche esta janela e rode de novo.
goto :fim

:erro_git
echo.
echo [ERRO] O Git retornou um erro (veja a mensagem acima).
echo  Se aparecer "dubious ownership", rode este comando uma vez:
echo    git config --global --add safe.directory "%CD%"
goto :fim

:erro_mesclar
echo.
echo [ERRO] Nao foi possivel mesclar automaticamente (veja a mensagem acima).
echo  Se quiser ficar apenas com o conteudo desta pasta, rode de novo e
echo  escolha a opcao 2.
goto :fim

:erro_push
echo.
echo [ERRO] O envio continuou falhando (veja a mensagem acima).
goto :fim

:fim
echo.
pause
endlocal
