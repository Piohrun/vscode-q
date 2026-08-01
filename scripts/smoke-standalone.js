#!/usr/bin/env node

'use strict';

/* eslint-disable @typescript-eslint/no-var-requires */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');

const packageRoot = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..');
const launcher = path.join(packageRoot, 'scripts', 'q-language-server.js');
const runtime = path.join(packageRoot, 'dist', 'tree-sitter.wasm');
const grammar = path.join(packageRoot, 'assets', 'tree-sitter-q.wasm');
const server = path.join(packageRoot, 'dist', 'server.js');
const wasmMagic = Buffer.from([0x00, 0x61, 0x73, 0x6d]);

for (const artifact of [launcher, server, runtime, grammar]) {
    assert.ok(fs.statSync(artifact).isFile(), `missing standalone artifact: ${artifact}`);
}
for (const wasm of [runtime, grammar]) {
    assert.deepStrictEqual(fs.readFileSync(wasm).subarray(0, 4), wasmMagic, `invalid WASM: ${wasm}`);
}

const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'q-language-server-'));
const child = spawn(process.execPath, [launcher, '--stdio'], {
    cwd: workspace,
    stdio: ['pipe', 'pipe', 'pipe'],
});
let stdout = Buffer.alloc(0);
let stderr = '';
let finished = false;

const timeout = setTimeout(() => finish(new Error(`language server timed out\n${stderr}`)), 15000);

function send(message) {
    const json = JSON.stringify(message);
    child.stdin.write(`Content-Length: ${Buffer.byteLength(json)}\r\n\r\n${json}`);
}

function finish(error) {
    if (finished) return;
    finished = true;
    clearTimeout(timeout);
    if (!child.killed) child.kill();
    fs.rmSync(workspace, { recursive: true, force: true });
    if (error) {
        console.error(error.stack || error.message || error);
        process.exitCode = 1;
    } else {
        console.log('Standalone q language server smoke test passed.');
    }
}

function receive(message) {
    if (message.id === 1) {
        try {
            assert.ok(message.result, `initialize failed: ${JSON.stringify(message.error)}`);
            assert.strictEqual(message.result.capabilities.definitionProvider, true);
        } catch (error) {
            finish(error);
            return;
        }
        send({ jsonrpc: '2.0', method: 'initialized', params: {} });
        send({ jsonrpc: '2.0', id: 2, method: 'shutdown', params: null });
    } else if (message.id === 2) {
        send({ jsonrpc: '2.0', method: 'exit' });
        finish();
    }
}

child.stdout.on('data', (chunk) => {
    stdout = Buffer.concat([stdout, chunk]);
    // eslint-disable-next-line no-constant-condition
    while (true) {
        const separator = stdout.indexOf('\r\n\r\n');
        if (separator < 0) return;
        const headers = stdout.subarray(0, separator).toString('ascii');
        const match = /Content-Length: (\d+)/i.exec(headers);
        if (!match) {
            finish(new Error(`invalid LSP response headers: ${headers}`));
            return;
        }
        const contentLength = Number(match[1]);
        const messageEnd = separator + 4 + contentLength;
        if (stdout.length < messageEnd) return;
        const body = stdout.subarray(separator + 4, messageEnd).toString('utf8');
        stdout = stdout.subarray(messageEnd);
        try {
            receive(JSON.parse(body));
        } catch (error) {
            finish(error);
            return;
        }
    }
});
child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
child.on('error', finish);
child.on('exit', (code, signal) => {
    if (!finished) finish(new Error(`language server exited early (${code ?? signal})\n${stderr}`));
});

send({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
        processId: process.pid,
        rootUri: pathToFileURL(workspace).href,
        capabilities: {},
        workspaceFolders: [{ uri: pathToFileURL(workspace).href, name: 'smoke-test' }],
    },
});
