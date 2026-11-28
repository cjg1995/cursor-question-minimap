#!/usr/bin/env bash
# Shared runtime resolution, health checks, and launchd helpers for macOS scripts.

resolve_node_bin() {
  if [[ -n "${NODE_BIN:-}" && -x "${NODE_BIN}" ]]; then
    printf '%s\n' "${NODE_BIN}"
    return 0
  fi
  local candidate
  if candidate="$(command -v node 2>/dev/null)" && [[ -x "$candidate" ]]; then
    printf '%s\n' "$candidate"
    return 0
  fi
  for candidate in \
    "/opt/homebrew/bin/node" \
    "/usr/local/bin/node" \
    "$HOME/.volta/bin/node" \
    "$HOME/.asdf/shims/node"
  do
    if [[ -x "$candidate" ]]; then
      printf '%s\n' "$candidate"
      return 0
    fi
  done
  if [[ -d "$HOME/.nvm/versions/node" ]]; then
    candidate="$(ls -1d "$HOME"/.nvm/versions/node/*/bin/node 2>/dev/null | sort -V | tail -n 1 || true)"
    if [[ -n "$candidate" && -x "$candidate" ]]; then
      printf '%s\n' "$candidate"
      return 0
    fi
  fi
  return 1
}

node_supports_builtin_sqlite() {
  local node_bin="$1"
  "$node_bin" --disable-warning=ExperimentalWarning -e "require('node:sqlite')" >/dev/null 2>&1
}

resolve_python_bin() {
  if [[ -n "${PYTHON_BIN:-}" && -x "${PYTHON_BIN}" ]]; then
    printf '%s\n' "${PYTHON_BIN}"
    return 0
  fi
  local candidate
  for candidate in "$(command -v python3 2>/dev/null || true)" "/opt/homebrew/bin/python3" "/usr/local/bin/python3" "/usr/bin/python3"; do
    if [[ -n "$candidate" && -x "$candidate" ]]; then
      printf '%s\n' "$candidate"
      return 0
    fi
  done
  return 1
}

read_json_field() {
  local file="$1"
  local field="$2"
  local node_bin=""
  if node_bin="$(resolve_node_bin)"; then
    "$node_bin" -e 'const fs=require("node:fs"); const obj=JSON.parse(fs.readFileSync(process.argv[1],"utf8").replace(/^\uFEFF/,"")); const v=obj[process.argv[2]]; if (v !== undefined && v !== null) process.stdout.write(String(v));' "$file" "$field"
    return 0
  fi
  local py_bin=""
  if py_bin="$(resolve_python_bin)"; then
    "$py_bin" -c 'import json,sys; obj=json.load(open(sys.argv[1], encoding="utf-8-sig")); v=obj.get(sys.argv[2]); sys.stdout.write("" if v is None else str(v))' "$file" "$field"
    return 0
  fi
  return 1
}

test_helper_health() {
  local config_file="$1"
  [[ -f "$config_file" ]] || return 1
  local host port token response
  host="$(read_json_field "$config_file" host)"
  port="$(read_json_field "$config_file" port)"
  token="$(read_json_field "$config_file" token)"
  host="${host:-127.0.0.1}"
  port="${port:-38457}"
  [[ -n "$token" ]] || return 1
  response="$(curl -fsS --max-time 2 -H "X-Cursor-Question-Minimap-Token: $token" "http://${host}:${port}/health" 2>/dev/null)" || return 1
  local node_bin=""
  if node_bin="$(resolve_node_bin)"; then
    "$node_bin" -e 'const r=JSON.parse(process.argv[1]); process.exit(r.status==="ok" && ["node:sqlite","python:sqlite3"].includes(r.driver) ? 0 : 1)' "$response"
    return $?
  fi
  local py_bin=""
  if py_bin="$(resolve_python_bin)"; then
    "$py_bin" -c 'import json,sys; r=json.loads(sys.argv[1]); sys.exit(0 if r.get("status")=="ok" and r.get("driver") in ("node:sqlite","python:sqlite3") else 1)' "$response"
    return $?
  fi
  return 1
}

xml_escape() {
  local s="$1"
  s="${s//&/&amp;}"
  s="${s//</&lt;}"
  s="${s//>/&gt;}"
  s="${s//\"/&quot;}"
  s="${s//\'/&apos;}"
  printf '%s' "$s"
}

is_owned_process() {
  local pid="$1"
  local needle="$2"
  [[ "$pid" =~ ^[0-9]+$ ]] || return 1
  kill -0 "$pid" 2>/dev/null || return 1
  local cmd
  cmd="$(ps -p "$pid" -o command= 2>/dev/null || true)"
  [[ "$cmd" == *"$needle"* ]]
}

find_owned_pids() {
  local needle="$1"
  ps -eo pid=,command= 2>/dev/null | while IFS= read -r line; do
    local pid cmd
    pid="${line#"${line%%[![:space:]]*}"}"
    cmd="${pid#*[[:space:]]}"
    pid="${pid%%[[:space:]]*}"
    if [[ "$pid" =~ ^[0-9]+$ && "$pid" != "$$" && "$cmd" == *"$needle"* ]]; then
      printf '%s\n' "$pid"
    fi
  done
}

stop_owned_pid() {
  local pid="$1"
  kill -TERM "$pid" 2>/dev/null || true
  local i
  for i in 1 2 3 4 5 6 7 8 9 10; do
    kill -0 "$pid" 2>/dev/null || return 0
    sleep 0.2
  done
  kill -KILL "$pid" 2>/dev/null || true
}

launchd_domain() {
  printf 'gui/%s\n' "$(id -u)"
}

bootout_launch_agent() {
  local label="$1"
  local plist="$2"
  [[ "$(uname -s)" == "Darwin" ]] || return 0
  command -v launchctl >/dev/null 2>&1 || return 0
  local domain
  domain="$(launchd_domain)"
  launchctl bootout "${domain}/${label}" >/dev/null 2>&1 || launchctl bootout "$domain" "$plist" >/dev/null 2>&1 || launchctl unload -w "$plist" >/dev/null 2>&1 || true
}

bootstrap_launch_agent() {
  local label="$1"
  local plist="$2"
  [[ "$(uname -s)" == "Darwin" ]] || return 1
  command -v launchctl >/dev/null 2>&1 || return 1
  local domain
  domain="$(launchd_domain)"
  bootout_launch_agent "$label" "$plist"
  if launchctl bootstrap "$domain" "$plist" >/dev/null 2>&1; then
    launchctl kickstart -k "${domain}/${label}" >/dev/null 2>&1 || true
    return 0
  fi
  launchctl load -w "$plist" >/dev/null 2>&1
}
