#!/usr/bin/env bash
# Instala o actualiza Núcleo en el servidor. Se puede repetir sin romper nada.
# Requisitos: Docker, uv, nvm (Node 22), Caddy, .env raíz, BackEnd/.env
# (ver deploy/backend.env.ejemplo) y Mosquitto/certs + Mosquitto/config/passwd.
# Uso, desde la carpeta del proyecto:  bash deploy/instalar.sh
# La web se compila contra la API real; para volver a los datos simulados:
#   WEB_USE_MOCKS=true bash deploy/instalar.sh
set -euo pipefail

raiz="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
usuario="$(id -un)"
paso() { printf '\n== %s\n' "$1"; }
export DJANGO_SETTINGS_MODULE=config.settings.production

[[ -f "$raiz/.env" ]] || { echo "Falta .env en la raíz: corre bash deploy/restaurar.sh ~/traspaso"; exit 1; }
[[ -f "$raiz/BackEnd/.env" ]] || { echo "Falta BackEnd/.env: corre bash deploy/configurar_env.sh"; exit 1; }
if [[ ! -f "$raiz/Mosquitto/certs/ca.crt" || ! -f "$raiz/Mosquitto/config/passwd" ]]; then
  echo "Faltan los certificados o usuarios del broker: cópialos de tu PC o corre bash Mosquitto/preparar.sh"; exit 1
fi

paso "Contenedores: PostgreSQL, TimescaleDB, Redis y Mosquitto"
cd "$raiz"
docker compose up -d --wait postgres timescaledb redis
docker compose up -d mosquitto

# URL pública de la API (primer origen de CORS_ALLOWED_ORIGINS): absoluta, para que el canal
# en vivo se abra en wss://bynucleo.com/ws/panel/.
origen="$(sed -n 's/^CORS_ALLOWED_ORIGINS=\([^,]*\).*/\1/p' "$raiz/BackEnd/.env")"
[[ "$origen" == https://* ]] || { echo "CORS_ALLOWED_ORIGINS no trae la URL https del servidor"; exit 1; }

paso "Backend: variables de seguridad de BackEnd/.env"
# Se agregan solo si faltan (un .env de una versión anterior). La llave de cifrado se crea ANTES
# de migrar: la migración cifra los datos personales con ella.
agregar_env() {  # VARIABLE valor comentario
  grep -q "^$1=" "$raiz/BackEnd/.env" || printf '\n# %s\n%s=%s\n' "$3" "$1" "$2" >> "$raiz/BackEnd/.env"
}
if ! grep -q '^NUCLEO_CLAVE_CIFRADO=.' "$raiz/BackEnd/.env"; then
  sed -i '/^NUCLEO_CLAVE_CIFRADO=$/d' "$raiz/BackEnd/.env"
  agregar_env NUCLEO_CLAVE_CIFRADO "$(python3 -c 'import base64, os; print(base64.urlsafe_b64encode(os.urandom(32)).decode())')" \
    "Llave de los datos cifrados en la base. GUARDA UNA COPIA FUERA DEL SERVIDOR: sin ella no se leen."
  echo "Se creó NUCLEO_CLAVE_CIFRADO en BackEnd/.env: guarda una copia en tu gestor de contraseñas."
fi
agregar_env NUCLEO_CONFIAR_CF_CONNECTING_IP True "IP real del visitante detrás de Cloudflare Tunnel (límites y bitácora)"
agregar_env NUCLEO_URL_WEB "$origen" "Web para el enlace de recuperación de contraseña"
chmod 600 "$raiz/BackEnd/.env"

paso "Backend: entorno de Python 3.12 y dependencias"
cd "$raiz/BackEnd"
[[ -x .venv/bin/python ]] || uv venv --python 3.12 .venv
uv pip install --python .venv/bin/python -r requirements.txt
# Voz de Nico: Supertonic 2 (voces masculinas M1 a M5; se usa M3) y Piper es_MX-ald-medium de
# respaldo (NUCLEO_VOZ_MOTOR=piper). Solo se descarga lo que falta: se puede repetir sin costo.
voces="$HOME/.local/share/nucleo/voces"
bajar() {  # bajar URL DESTINO: descarga a un temporal y lo mueve al terminar (sin archivos a medias)
  [[ -s "$2" ]] && return 0
  mkdir -p "$(dirname "$2")"
  curl -fsSL --retry 3 -o "$2.parcial" "$1" && mv "$2.parcial" "$2"
}
# Revisión fija de Hugging Face (la misma que fija supertonic==1.3.1).
base_st="https://huggingface.co/Supertone/supertonic-2/resolve/75e6727618a02f323c720cba9478152d4bc16ca4"
for archivo in onnx/duration_predictor.onnx onnx/text_encoder.onnx onnx/vector_estimator.onnx \
  onnx/vocoder.onnx onnx/tts.json onnx/unicode_indexer.json voice_styles/M{1,2,3,4,5}.json LICENSE; do
  bajar "$base_st/$archivo" "$voces/supertonic-2/$archivo"
done
# El .json de Piper trae "PhonemeType.ESPEAK" y Piper 1.8 espera "espeak": se corrige al descargarlo.
base_voz="https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/es/es_MX/ald/medium/es_MX-ald-medium"
if [[ ! -s "$voces/es_MX-ald-medium.onnx.json" ]]; then
  bajar "$base_voz.onnx.json" "$voces/es_MX-ald-medium.onnx.json"
  sed -i 's/"PhonemeType.ESPEAK"/"espeak"/' "$voces/es_MX-ald-medium.onnx.json"
fi
bajar "$base_voz.onnx" "$voces/es_MX-ald-medium.onnx"
.venv/bin/python manage.py check
.venv/bin/python manage.py migrate --noinput
.venv/bin/python manage.py migrate --database=iot --noinput
.venv/bin/python manage.py retencion_lecturas
.venv/bin/python manage.py collectstatic --noinput
mkdir -p media

# NUCLEO_SIN_WEB=1: la web ya llegó compilada a FrontEnd/dist desde el equipo de compilación
# (deploy/README.md, «Despliegue en dos equipos»); aquí no se vuelve a compilar.
if [[ -n "${NUCLEO_SIN_WEB:-}" ]]; then
  [[ -f "$raiz/FrontEnd/dist/index.html" ]] || { echo "NUCLEO_SIN_WEB=1 pero falta FrontEnd/dist/index.html"; exit 1; }
  paso "Web: se usa la compilada que ya está en FrontEnd/dist"
else
paso "Web: build de producción (mocks: ${WEB_USE_MOCKS:-false}, API: $origen/api/v1)"
export NVM_DIR="$HOME/.nvm"
# shellcheck disable=SC1091
[[ -s "$NVM_DIR/nvm.sh" ]] && . "$NVM_DIR/nvm.sh"
cd "$raiz/FrontEnd"
npm ci --no-audit --no-fund
# Las variables del proceso tienen prioridad sobre FrontEnd/.env.
# VITE_DEMO_PASSWORD vacía: la pantalla de acceso no muestra las cuentas demo en internet.
VITE_API_BASE_URL="$origen/api/v1" VITE_USE_MOCKS="${WEB_USE_MOCKS:-false}" \
  VITE_MOCK_ROL="${WEB_MOCK_ROL:-SUPER}" VITE_DEMO_PASSWORD= \
  NODE_OPTIONS=--max-old-space-size=1536 npm run build
fi

paso "Caddy y servicios de systemd (pide sudo)"
# Clave del puente de Nico AI: con ella corre Ollama (la IA la llama el backend).
puente="$(sed -n 's/^IA_PUENTE_CLAVE=//p' "$raiz/BackEnd/.env")"
plantilla() { sed -e "s#__RAIZ__#$raiz#g" -e "s#__USUARIO__#$usuario#g" "$raiz/deploy/$1" | sudo tee "$2" >/dev/null; }
sudo install -d /etc/caddy/sitios
# Huella de la configuración de Caddy antes de reescribirla: si no cambia, no se recarga (abajo).
huella_caddy() { sudo cat /etc/caddy/Caddyfile /etc/caddy/sitios/*.caddy 2>/dev/null | sha256sum; }
caddy_antes="$(huella_caddy)"
if ! grep -q 'import /etc/caddy/sitios/\*.caddy' /etc/caddy/Caddyfile 2>/dev/null; then
  printf '{\n\tauto_https off\n}\n\nimport /etc/caddy/sitios/*.caddy\n' | sudo tee /etc/caddy/Caddyfile >/dev/null
fi
plantilla nucleo.caddy /etc/caddy/sitios/nucleo.caddy
# Límite de memoria de Caddy (sirve Núcleo, TMO y el panel): hoy usa ~90 MB.
sudo install -d /etc/systemd/system/caddy.service.d
printf '[Service]\nMemoryHigh=200M\nMemoryMax=256M\n' | sudo tee /etc/systemd/system/caddy.service.d/memoria.conf >/dev/null
servicios=(nucleo-daphne nucleo-mqtt nucleo-sin-conexion nucleo-reportes-cola)
temporizados=(nucleo-reportes nucleo-respaldo nucleo-prueba-restauracion nucleo-recursos nucleo-vida-sensores)
for unidad in "${servicios[@]}" "${temporizados[@]}" nucleo-aviso@; do
  plantilla "$unidad.service" "/etc/systemd/system/$unidad.service"
done
for unidad in "${temporizados[@]}"; do
  plantilla "$unidad.timer" "/etc/systemd/system/$unidad.timer"
done
sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
sudo systemctl daemon-reload
# Con /etc/nucleo-respaldo-remoto los respaldos y la prueba de restauración los hace el equipo
# de compilación (deploy/README.md, «Respaldos desde el equipo de compilación»): aquí quedan apagados.
remotos=()
if [[ -e /etc/nucleo-respaldo-remoto ]]; then
  remotos=(nucleo-respaldo.timer nucleo-prueba-restauracion.timer)
  temporizados=(nucleo-reportes nucleo-recursos nucleo-vida-sensores)
fi
timers=("${temporizados[@]/%/.timer}")
sudo systemctl enable "${servicios[@]}" "${timers[@]}" caddy
sudo systemctl restart "${servicios[@]}"
sudo systemctl restart "${timers[@]}"
(( ${#remotos[@]} )) && sudo systemctl disable --now "${remotos[@]}" 2>/dev/null || true
# Caddy 2.6 de Debian a veces truena al recargar («panic: context: internal error: missing cancel
# error»): el proceso muere, la unidad se queda en «reloading» y `systemctl reload` espera para
# siempre. Por eso el reload tiene tiempo máximo y, si falla o Caddy no queda respondiendo, se reinicia.
# Mientras tanto Caddy no atiende y Cloudflare contesta 502 a la web (2026-11-29: 30 s caído en
# un despliegue), así que solo se recarga si su configuración cambió o si no está corriendo.
recargar_caddy() {
  if sudo timeout 10 systemctl reload caddy && sleep 2 && systemctl is-active --quiet caddy \
    && curl -fsS -o /dev/null -m 5 http://127.0.0.1:2019/config/; then
    return 0
  fi
  echo "Caddy no se recargó bien: se reinicia" >&2
  sudo systemctl restart caddy
}
if ! systemctl is-active --quiet caddy; then
  sudo systemctl restart caddy
elif [[ "$(huella_caddy)" != "$caddy_antes" ]]; then
  recargar_caddy
else
  echo "Caddy: la configuración no cambió, no se recarga"
fi
# Página de descarga del APK (app.bynucleo.com): se regenera por si cambió la plantilla deploy/descarga.html
if compgen -G "$raiz/deploy/descargas/nucleo-*.apk" >/dev/null; then
  bash "$raiz/deploy/compilar_apk.sh" --indice || true
fi

if [[ -n "$puente" ]]; then
  paso "IA local de Nico AI (Ollama, $(sed -n 's/^IA_MODELO_LOCAL=//p' "$raiz/BackEnd/.env" | grep . || echo qwen3:4b-instruct))"
  cd "$raiz"
  docker compose --profile ia up -d ollama
  modelo="$(sed -n 's/^IA_MODELO_LOCAL=//p' "$raiz/BackEnd/.env")"
  for _ in 1 2 3 4 5; do docker exec nucleo_ollama ollama list >/dev/null 2>&1 && break; sleep 2; done
  docker exec nucleo_ollama ollama pull "${modelo:-qwen3:4b-instruct}"
else
  # Sin clave el puente está apagado: Ollama no corre ni ocupa memoria.
  (cd "$raiz" && docker compose --profile ia stop ollama >/dev/null 2>&1 || true)
fi

paso "Comprobación"
sleep 3
curl -fsS -o /dev/null http://127.0.0.1:8081/ && echo "Web: OK"
curl -fsS http://127.0.0.1:8081/api/v1/health/ && echo
systemctl --no-pager --lines=0 status nucleo-mqtt | head -3
# Dominio propio con Cloudflare Tunnel (https://bynucleo.com): con CLOUDFLARE_TUNEL (ID del túnel)
# en el .env raíz y sus credenciales en /etc/cloudflared/<ID>.json (ver deploy/README.md).
tunel="$(sed -n 's/^CLOUDFLARE_TUNEL=//p' "$raiz/.env")"
if [[ -n "$tunel" ]] && command -v cloudflared >/dev/null; then
  paso "Cloudflare Tunnel de Núcleo (https://bynucleo.com)"
  # Reiniciar el túnel deja toda la web en 502 de Cloudflare hasta que vuelve a conectar, y el
  # cierre a veces se cuelga hasta que systemd lo mata (2026-11-29: 90 s sin túnel en un
  # despliegue). Por eso solo se reinicia si la configuración cambió o si no está corriendo, y
  # con un tiempo máximo de cierre corto.
  nueva_conf="$(sed "s#__TUNEL__#$tunel#g" "$raiz/deploy/cloudflared.yml")"
  conf_cambio=0
  if [[ "$(sudo cat /etc/cloudflared/config.yml 2>/dev/null)" != "$nueva_conf" ]]; then
    printf '%s\n' "$nueva_conf" | sudo tee /etc/cloudflared/config.yml >/dev/null
    conf_cambio=1
  fi
  [[ -f /etc/systemd/system/cloudflared.service ]] || sudo cloudflared service install
  sudo install -d /etc/systemd/system/cloudflared.service.d
  cierre='[Service]\nTimeoutStopSec=15\n'
  if [[ "$(sudo cat /etc/systemd/system/cloudflared.service.d/cierre.conf 2>/dev/null)" != "$(printf "$cierre")" ]]; then
    printf "$cierre" | sudo tee /etc/systemd/system/cloudflared.service.d/cierre.conf >/dev/null
    sudo systemctl daemon-reload
  fi
  sudo systemctl enable cloudflared >/dev/null
  if (( conf_cambio )) || ! systemctl is-active --quiet cloudflared; then
    sudo systemctl restart cloudflared
  else
    echo "Cloudflare Tunnel: la configuración no cambió, no se reinicia"
  fi
fi
echo "Núcleo listo en http://127.0.0.1:8081"
