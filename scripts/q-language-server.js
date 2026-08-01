#!/usr/bin/env node

'use strict';

/* eslint-disable @typescript-eslint/no-var-requires */

const fs = require('fs');
const path = require('path');

const repositoryRoot = path.resolve(__dirname, '..');
const requiredArtifacts = [
    path.join(repositoryRoot, 'dist', 'server.js'),
    path.join(repositoryRoot, 'dist', 'tree-sitter.wasm'),
    path.join(repositoryRoot, 'assets', 'tree-sitter-q.wasm'),
];
const missingArtifacts = requiredArtifacts.filter((artifact) => !fs.existsSync(artifact));

if (missingArtifacts.length > 0) {
    console.error('q-language-server is not built. Missing required artifacts:');
    for (const artifact of missingArtifacts) {
        console.error(`  ${artifact}`);
    }
    console.error('Run `npm ci && npm run build:server` in the vscode-q repository.');
    process.exit(1);
}

require(requiredArtifacts[0]);
