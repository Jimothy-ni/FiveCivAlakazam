/**
 * Runs a generated script in Lua 5.1, the game's version, where this machine has it: a `lua5.1` program, or the Lua
 * library through Python (nothing is installed for it). Tests of behaviour skip without one; the checks of the
 * script's text always run. LuaJIT is not taken: it accepts words of later versions, which the game refuses.
 */

import { spawnSync } from 'node:child_process';

const LIBRARY = `
import ctypes, sys
lib = ctypes.CDLL('liblua5.1.so.0')
lib.luaL_newstate.restype = ctypes.c_void_p
lib.lua_tolstring.restype = ctypes.c_char_p
lib.luaL_openlibs.argtypes = [ctypes.c_void_p]
lib.luaL_loadstring.argtypes = [ctypes.c_void_p, ctypes.c_char_p]
lib.lua_pcall.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_int, ctypes.c_int]
lib.lua_tolstring.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_void_p]
L = lib.luaL_newstate()
lib.luaL_openlibs(L)
if lib.luaL_loadstring(L, sys.stdin.buffer.read()) or lib.lua_pcall(L, 0, 0, 0):
    sys.exit(lib.lua_tolstring(L, -1, None).decode())
ctypes.CDLL(None).fflush(None)
`;

const WAYS: [string, string[]][] = [
  ['lua5.1', ['-']],
  ['python3', ['-I', '-c', LIBRARY]],
];
const way = WAYS.find(([program, args]) => {
  const r = spawnSync(program, args, { input: 'print(_VERSION, jit)', encoding: 'utf8' });
  return r.status === 0 && r.stdout === 'Lua 5.1\tnil\n';
});

export const HAS_LUA = way !== undefined;
// The run on Linux installs one (.github/workflows), so there the scripts are never passed over without a word.
if (!HAS_LUA && process.env.CI && process.platform === 'linux') throw new Error('No Lua 5.1 here, so no generated script would be run: install lua5.1.');

/**
 * What stock Lua has and the game's does not: gone before anything runs, so
 * a script that calls one fails here as it would in the game. LOADER keeps the two the stand-in for the game starts
 * its scripts with.
 */
const AS_THE_GAME =
  'LOADER = { loadstring = loadstring, setfenv = setfenv } ' +
  'for _, k in ipairs({ "setfenv", "getfenv", "module", "require", "load", "loadfile", "loadstring", "io", "package" }) do _G[k] = nil end ' +
  'for k in pairs(os) do if k ~= "clock" and k ~= "date" and k ~= "time" and k ~= "difftime" then os[k] = nil end end ';

/**
 * A script that never ends is stopped by Lua itself after this many of its instructions (the largest map's scatter, the
 * longest here, stays under half), so it fails its test and leaves no program running even if the test's own is stopped;
 * the time limit is for what does not count them.
 */
const MOST_INSTRUCTIONS = 200_000_000;
const MOST_TIME = 60_000;
/** On the script's first line, so its line numbers stay. */
const LIMIT = (instructions: number) => `debug.sethook(function() error("stopped: it ran ${instructions} instructions, an endless loop?", 2) end, "", ${instructions}) `;

/** The lines the script prints; its error is thrown, an endless loop's too. */
export function runLua(script: string, instructions = MOST_INSTRUCTIONS): string[] {
  const r = spawnSync(way![0], way![1], { input: LIMIT(instructions) + AS_THE_GAME + script, encoding: 'utf8', timeout: MOST_TIME, killSignal: 'SIGKILL' });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(r.stderr || `Lua stopped with ${r.status}`);
  return r.stdout.split('\n').filter(Boolean);
}
