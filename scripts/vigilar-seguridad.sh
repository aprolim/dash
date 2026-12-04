#!/bin/bash
# ============================================================
#  VIGILANCIA DE SEGURIDAD — SENADO
# ============================================================
#  Ubicación: /var/www/dash/scripts/vigilar-seguridad.sh
#
#  Vive dentro del repositorio del CMS a propósito: así cualquier
#  modificación aparece en `git status` y queda en el historial. Si
#  alguien lo altera, git lo delata.
#
#  Detecta reapariciones del malware que comprometió este servidor el
#  2026-12-02/03 (backdoor "_LILITH_VITE_V3" con C2 en 157.245.86.121)
#  y otras señales de intrusión.
#
#  USO
#    ./scripts/vigilar-seguridad.sh              → informe completo
#    ./scripts/vigilar-seguridad.sh --alerta     → solo problemas (para cron)
#    ./scripts/vigilar-seguridad.sh --json       → una línea JSON
#
#  AUTOMATIZAR (desde el CMS)
#    crontab -e
#    */30 * * * * /var/www/dash/scripts/vigilar-seguridad.sh --alerta >> /var/log/vigilar-seguridad.log 2>&1
# ============================================================

set -uo pipefail

# ── Configuración ──────────────────────────────────────────
IPS_C2=(
  "157.245.86.121"
)

# Patrones del malware conocido (v1 y v2).
#
# ⚠️ Solo cadenas MUY específicas del malware. Se dejaron fuera a propósito
#    `.vg.js`, `GHOST_OK` y `node_init.cjs` sueltos: aparecen en el código
#    legítimo y en la caché de npm (metadatos de paquetes) como subcadena,
#    lo que generaba falsos positivos. Los payloads se detectan por NOMBRE
#    DE ARCHIVO en el bloque 1 ("find"), no por su contenido.
PATRONES=(
  "lab-6ff805c85a1153d7"
  "_LILITH_VITE_V3"
  "_lilith_orig_emit"
  "672e9988"
  "157.245.86.121"
)

# Rutas donde buscar (excluye directorios con falsos positivos)
RUTAS_BUSQUEDA=(
  "/var/www"
  "/root"
  "/tmp"
  "/etc"
  "/usr/local"
  "/opt"
  "/srv"
  "/home"
)

# Perfiles de shell que no deben contener node_init
PERFILES=(
  "/root/.bashrc"
  "/root/.profile"
  "/root/.bash_login"
  "/root/.bash_logout"
  "/etc/profile"
  "/etc/bash.bashrc"
  "/etc/environment"
)

# Estado (contadores de iptables entre ejecuciones)
DIR_ESTADO="/var/lib/vigilar-seg"

# ── Colores ────────────────────────────────────────────────
if [ -t 1 ]; then
  R="\033[0;31m"; G="\033[0;32m"; Y="\033[1;33m"; B="\033[0;34m"; N="\033[0m"
else
  R=""; G=""; Y=""; B=""; N=""
fi

MODO="normal"
case "${1:-}" in
  --alerta) MODO="alerta" ;;
  --json)   MODO="json" ;;
esac

PROBLEMAS=0
TOTAL_CHECKS=0

# ⚠️ Todas estas funciones terminan en `return 0` (o `:`).
#
# Motivo: cuando la última orden de una función es un `[ ... ] && printf`,
# si la condición es FALSA la función devuelve 1. Ese código de salida se
# cuela en la salida estándar cuando la llamada se hace dentro de una
# expansión, y aparecía como un "1" pegado al final de cada línea.
# Tampoco pueden usar `echo -e` con $1 suelto: si el mensaje contuviera
# comodines se expandirían.

ok() {
  TOTAL_CHECKS=$((TOTAL_CHECKS + 1))
  if [ "$MODO" = "normal" ]; then
    printf "  ${G}✅${N} %s\n" "$1"
  fi
  return 0
}

fail() {
  TOTAL_CHECKS=$((TOTAL_CHECKS + 1))
  PROBLEMAS=$((PROBLEMAS + 1))
  printf "  ${R}🚨 %s${N}\n" "$1"
  [ -n "${2:-}" ] && echo "$2" | sed 's/^/       /'
  return 0
}

warn() {
  TOTAL_CHECKS=$((TOTAL_CHECKS + 1))
  if [ "$MODO" = "normal" ]; then
    printf "  ${Y}⚠️  %s${N}\n" "$1"
  fi
  return 0
}

titulo() {
  if [ "$MODO" = "normal" ]; then
    printf "\n${B}── %s ──${N}\n" "$1"
  fi
  return 0
}

# ════════════════════════════════════════════════════════════
#  1. ARCHIVOS Y PATRONES DEL MALWARE
# ════════════════════════════════════════════════════════════
titulo "1. Archivos y patrones del malware"

HALLAZGOS=""
for ruta in "${RUTAS_BUSQUEDA[@]}"; do
  [ -d "$ruta" ] || continue
  for p in "${PATRONES[@]}"; do
    # -I ignora binarios (evita falsos positivos en .ko, .so, .mbn)
    # Exclusiones:
    #   .bak            → respaldos de configuración
    #   rules.v4        → las propias reglas de iptables contienen la IP del C2
    #   vigilar-...     → este script contiene los patrones que busca
    #   _cacache        → la caché de npm guarda metadatos/tarballs, no código activo
    #   *_history       → ¡CRÍTICO! los historiales de shell contienen los
    #                     comandos de búsqueda escritos por el administrador
    #                     (grep "_LILITH..." etc.) y generaban falsos positivos
    H=$(grep -rlI -- "$p" "$ruta" 2>/dev/null \
        | grep -v '\.bak$' \
        | grep -v 'rules\.v4$' \
        | grep -v 'vigilar-seguridad\.sh$' \
        | grep -v '/\.npm/_cacache/' \
        | grep -v '/\.bash_history$' \
        | grep -v '/\.zsh_history$' \
        | grep -v '/\.python_history$' \
        | grep -v '/\.lesshst$' \
        | head -5)
    [ -n "$H" ] && HALLAZGOS="${HALLAZGOS}${H}"$'\n'
  done
done

HALLAZGOS=$(echo "$HALLAZGOS" | sed '/^$/d' | sort -u)
if [ -n "$HALLAZGOS" ]; then
  fail "Código del malware encontrado en disco" "$HALLAZGOS"
else
  ok "Sin código malicioso en /var/www, /root, /tmp, /etc, /usr/local, /opt, /srv, /home"
fi

TRAMPAS=$(find / -xdev \( -name ".node_init.cjs" -o -name ".v33.cjs" -o -name ".vg.js" \) 2>/dev/null | head -5)
if [ -n "$TRAMPAS" ]; then
  fail "Payloads presentes en disco" "$TRAMPAS"
else
  ok "Sin payloads (.node_init.cjs / .v33.cjs / .vg.js)"
fi

# ════════════════════════════════════════════════════════════
#  2. PERSISTENCIA EN SHELL
# ════════════════════════════════════════════════════════════
titulo "2. Persistencia en perfiles de shell"

PERSIST=""
for f in "${PERFILES[@]}"; do
  [ -f "$f" ] || continue
  H=$(grep -nE "node_init|LILITH|157\.245\.86\.121" "$f" 2>/dev/null)
  [ -n "$H" ] && PERSIST="${PERSIST}${f}: ${H}"$'\n'
done
for f in /home/*/.bashrc /home/*/.profile /home/*/.bash_profile; do
  [ -f "$f" ] || continue
  H=$(grep -nE "node_init|LILITH|157\.245\.86\.121" "$f" 2>/dev/null)
  [ -n "$H" ] && PERSIST="${PERSIST}${f}: ${H}"$'\n'
done
for f in /etc/profile.d/*.sh; do
  [ -f "$f" ] || continue
  H=$(grep -nE "node_init|LILITH|NODE_OPTIONS.*require" "$f" 2>/dev/null)
  [ -n "$H" ] && PERSIST="${PERSIST}${f}: ${H}"$'\n'
done

if [ -n "$PERSIST" ]; then
  fail "Línea maliciosa en un perfil de shell" "$PERSIST"
else
  ok "Perfiles de shell limpios"
fi

# ════════════════════════════════════════════════════════════
#  3. NODE_OPTIONS
# ════════════════════════════════════════════════════════════
titulo "3. NODE_OPTIONS"

if [ -n "${NODE_OPTIONS:-}" ]; then
  fail "NODE_OPTIONS definido: ${NODE_OPTIONS}"
else
  ok "NODE_OPTIONS vacío en esta sesión"
fi

NOPT_PM2=""
if command -v pm2 >/dev/null 2>&1; then
  for id in $(pm2 jlist 2>/dev/null | grep -o '"pm_id":[0-9]*' | cut -d: -f2); do
    V=$(pm2 env "$id" 2>/dev/null | grep -i "^NODE_OPTIONS" | head -1)
    [ -n "$V" ] && NOPT_PM2="${NOPT_PM2}ID $id → $V"$'\n'
  done
fi

if [ -n "$NOPT_PM2" ]; then
  fail "NODE_OPTIONS en procesos PM2" "$NOPT_PM2"
else
  ok "Sin NODE_OPTIONS en PM2"
fi

# ════════════════════════════════════════════════════════════
#  4. CONEXIONES AL C2 Y CONTADOR
# ════════════════════════════════════════════════════════════
titulo "4. Conexiones al servidor de control (C2)"

mkdir -p "$DIR_ESTADO" 2>/dev/null
CONN=""
NUEVO_INTENTO=0

for ip in "${IPS_C2[@]}"; do
  C=$(ss -tunap 2>/dev/null | grep -F "$ip")
  [ -n "$C" ] && CONN="${CONN}${C}"$'\n'

  # Contador de paquetes que el firewall ha bloqueado.
  #
  # ⚠️ Hay DOS reglas por IP (INPUT y OUTPUT), así que awk devuelve dos
  #    números. Se suman para obtener un único valor comparable: si la suma
  #    crece, alguien intentó conectar en cualquier dirección.
  #    Antes se comparaba la cadena completa ("0 3 "), que cambiaba de orden
  #    entre ejecuciones y generaba falsos positivos.
  CNT=$(iptables -L -n -v 2>/dev/null | grep -F "$ip" | awk '{s += $1} END {print s+0}')
  ARCHIVO="$DIR_ESTADO/$ip.pkts"

  if [ -f "$ARCHIVO" ]; then
    ANTERIOR=$(cat "$ARCHIVO" 2>/dev/null || echo "")
    if [ "$CNT" != "$ANTERIOR" ] && [ -n "$CNT" ]; then
      NUEVO_INTENTO=1
      echo -e "  ${R}🚨 Intento NUEVO de conexión a $ip — contador: ${ANTERIOR} → ${CNT}${N}"

      # Mostrar qué proceso lo intenta, si aún está vivo
      PROC=$(ss -tunap 2>/dev/null | grep -F "$ip" | grep -o 'users:(("[^"]*"' | head -1)
      [ -n "$PROC" ] && echo -e "       proceso: $PROC"
    fi
  fi
  echo "$CNT" > "$ARCHIVO" 2>/dev/null
done

if [ -n "$CONN" ]; then
  fail "Conexión activa al C2" "$CONN"
elif [ "$NUEVO_INTENTO" -eq 1 ]; then
  # El detalle y el 🚨 ya se imprimieron arriba; aquí solo se contabiliza.
  # ⚠️ La asignación debe ir en su propia sentencia sin `echo`: si se escribe
  #    `TOTAL_CHECKS=$((...))` suelta, bash imprime el resultado (el famoso "1").
  TOTAL_CHECKS=$((TOTAL_CHECKS + 1))
  PROBLEMAS=$((PROBLEMAS + 1))
else
  ok "Sin conexiones activas al C2"
fi

# ════════════════════════════════════════════════════════════
#  5. BLOQUEO DE FIREWALL
# ════════════════════════════════════════════════════════════
titulo "5. Reglas de bloqueo del C2"

FALTA_REGLA=0
for ip in "${IPS_C2[@]}"; do
  # -C comprueba la existencia de la regla, pero imprime su contenido por
  #   stderr cuando EXISTE. Sin redirigir, el modo --alerta ensuciaba el log
  #   con las dos líneas DROP en cada ejecución limpia.
  iptables -C OUTPUT -d "$ip" -j DROP >/dev/null 2>&1 || FALTA_REGLA=1
  iptables -C INPUT  -s "$ip" -j DROP >/dev/null 2>&1 || FALTA_REGLA=1
done

if [ "$FALTA_REGLA" -eq 1 ]; then
  fail "Falta la regla de bloqueo del C2 (¿reinició sin iptables-persistent?)"
else
  ok "Reglas INPUT + OUTPUT activas"
fi

if grep -qE "157\.245\.86\.121" /etc/iptables/rules.v4 2>/dev/null; then
  ok "Reglas persistidas en /etc/iptables/rules.v4"
else
  warn "Las reglas NO están en /etc/iptables/rules.v4 (se perderán al reiniciar)"
fi

# ════════════════════════════════════════════════════════════
#  6. CLAVES SSH
# ════════════════════════════════════════════════════════════
titulo "6. Claves SSH autorizadas"

CLAVES_AJENAS=""
for ak in /root/.ssh/authorized_keys /home/*/.ssh/authorized_keys; do
  [ -f "$ak" ] || continue
  # ⚠️ La variable se llama NUM_CLAVES, NO `N`: `N` es el código ANSI de reset
  #    de color. Al reutilizar `N` para contar, todos los printf posteriores
  #    imprimían el número en lugar del escape y se veía un "1" pegado.
  #    Tampoco vale `$(grep -c ... || echo 0)`: grep -c imprime el número Y
  #    devuelve 1 sin coincidencias, dejando dos líneas en la variable.
  NUM_CLAVES=$(grep -cvE '^\s*(#|$)' "$ak" 2>/dev/null)
  NUM_CLAVES=$(printf '%s' "${NUM_CLAVES:-0}" | head -1 | tr -dc '0-9')
  [ -z "$NUM_CLAVES" ] && NUM_CLAVES=0

  # Se espera una sola clave por usuario (la del administrador)
  if [ "$NUM_CLAVES" -gt 2 ]; then
    CLAVES_AJENAS="${CLAVES_AJENAS}${ak}: ${NUM_CLAVES} claves"$'\n'
  fi
done

if [ -n "$CLAVES_AJENAS" ]; then
  warn "Más claves de las esperadas:"
  [ "$MODO" = "normal" ] && echo "$CLAVES_AJENAS" | sed 's/^/       /'
else
  ok "Número de claves SSH normal"
fi

if sshd -T 2>/dev/null | grep -qi "permitrootlogin yes"; then
  warn "PermitRootLogin = yes (conviene restringirlo)"
else
  ok "PermitRootLogin restringido"
fi

# ════════════════════════════════════════════════════════════
#  7. PROCESOS Y PUERTOS
# ════════════════════════════════════════════════════════════
titulo "7. Procesos y puertos"

TOP=$(ps aux --sort=-%cpu 2>/dev/null | awk 'NR>1 && $3 > 80 {print $11" ("$3"%)"}' | head -3)
if [ -n "$TOP" ]; then
  warn "Procesos con CPU > 80%: $TOP"
else
  ok "Sin procesos con CPU anormal"
fi

PUERTOS_ESPERADOS="80|443|2222|27017|3000|3002|53"
RAROS=$(ss -tlnp 2>/dev/null | awk 'NR>1 {print $4}' | sed 's/.*://' | sort -u | grep -vE "^($PUERTOS_ESPERADOS)$" | tr '\n' ' ')
if [ -n "$RAROS" ]; then
  warn "Puertos a la escucha no habituales: $RAROS"
else
  ok "Solo puertos esperados a la escucha"
fi

# ════════════════════════════════════════════════════════════
#  8. TAREAS PROGRAMADAS
# ════════════════════════════════════════════════════════════
titulo "8. Tareas programadas"

CRON_MALO=""
for c in /etc/cron.d/* /var/spool/cron/crontabs/*; do
  [ -f "$c" ] || continue
  H=$(grep -lE "curl|wget|base64|node_init|157\.245" "$c" 2>/dev/null)
  [ -n "$H" ] && CRON_MALO="${CRON_MALO}${H}"$'\n'
done
CRON_USER=$(crontab -l 2>/dev/null | grep -E "curl|wget|base64|node_init|157\.245")
[ -n "$CRON_USER" ] && CRON_MALO="${CRON_MALO}crontab root: ${CRON_USER}"$'\n'

if [ -n "$CRON_MALO" ]; then
  fail "Tarea programada sospechosa" "$CRON_MALO"
else
  ok "Sin tareas sospechosas en cron"
fi

AT_JOBS=$(atq 2>/dev/null | head -3)
[ -n "$AT_JOBS" ] && warn "Trabajos 'at' pendientes: $AT_JOBS"

# ════════════════════════════════════════════════════════════
#  9. PRELOAD
# ════════════════════════════════════════════════════════════
titulo "9. Carga dinámica de librerías"

if [ -f /etc/ld.so.preload ]; then
  fail "/etc/ld.so.preload existe (no debería): $(cat /etc/ld.so.preload)"
else
  ok "Sin /etc/ld.so.preload"
fi

# ════════════════════════════════════════════════════════════
#  10. INTEGRIDAD DE node_modules (firma del backdoor)
# ════════════════════════════════════════════════════════════
titulo "10. Integridad de node_modules"

NMOD_MALO=""
for nm in /var/www/*/node_modules /var/www/*/*/node_modules; do
  [ -d "$nm" ] || continue
  for f in vite/dist/node/index.js vite/dist/node/cli.js vite/bin/vite.js; do
    T="$nm/$f"
    [ -f "$T" ] || continue
    # Un Vite legítimo empieza por import/comentario, nunca por un IIFE ofuscado
    if head -c 400 "$T" | grep -qE "^\s*;?\(function|_LILITH|lab-6ff805"; then
      NMOD_MALO="${NMOD_MALO}${T}"$'\n'
    fi
  done
done

if [ -n "$NMOD_MALO" ]; then
  fail "Archivo de Vite modificado (backdoor)" "$NMOD_MALO"
else
  ok "node_modules de Vite sin modificar"
fi

# ════════════════════════════════════════════════════════════
#  11. INTEGRIDAD DEL SISTEMA
# ════════════════════════════════════════════════════════════
titulo "11. Integridad de paquetes del sistema"

if command -v debsums >/dev/null 2>&1; then
  ROTOS=$(debsums -c 2>/dev/null | head -5)
  if [ -n "$ROTOS" ]; then
    warn "Paquetes con archivos alterados:"
    [ "$MODO" = "normal" ] && echo "$ROTOS" | sed 's/^/       /'
  else
    ok "Paquetes del sistema íntegros"
  fi
else
  warn "debsums no instalado (apt install debsums)"
fi

# ════════════════════════════════════════════════════════════
#  RESUMEN
# ════════════════════════════════════════════════════════════
FECHA=$(date '+%Y-%m-%d %H:%M:%S')
HOST=$(hostname)

if [ "$MODO" = "json" ]; then
  ESTADO="ok"
  [ "$PROBLEMAS" -gt 0 ] && ESTADO="alerta"
  echo "{\"fecha\":\"$FECHA\",\"host\":\"$HOST\",\"checks\":$TOTAL_CHECKS,\"problemas\":$PROBLEMAS,\"estado\":\"$ESTADO\"}"
  [ "$PROBLEMAS" -eq 0 ] && exit 0 || exit 1
fi

if [ "$PROBLEMAS" -eq 0 ]; then
  [ "$MODO" = "normal" ] && {
    echo -e "\n${G}════════════════════════════════════════════════════${N}"
    echo -e "${G}  ✅ SISTEMA LIMPIO — $FECHA${N}"
    echo -e "${G}════════════════════════════════════════════════════${N}"
  }
  exit 0
else
  echo -e "\n${R}════════════════════════════════════════════════════${N}"
  echo -e "${R}  🚨 $PROBLEMAS PROBLEMA(S) — $FECHA — $HOST${N}"
  echo -e "${R}════════════════════════════════════════════════════${N}"
  echo
  echo "  ACCIÓN INMEDIATA:"
  echo "    1. pm2 stop all"
  echo "    2. grep -rlI '_LILITH\\|lab-6ff805' /var/www/"
  echo "    3. Revisar /root/.bashrc /root/.profile /etc/profile"
  echo "    4. rm -rf node_modules && npm ci"
  echo "    5. iptables -C OUTPUT -d 157.245.86.121 -j DROP || iptables -A OUTPUT -d 157.245.86.121 -j DROP"
  echo
  exit 1
fi
