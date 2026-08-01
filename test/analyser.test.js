import fs from 'graceful-fs';
import os from 'os';
import path from 'path';
import { URI } from 'vscode-uri';
import Parser from 'web-tree-sitter';

jest.mock('../src/server/util/build-in-fs', () => ({
    buildInFs: [],
    buildInFsSigs: '',
}));

const Analyzer = require('../src/server/modules/analyser').default;

const connection = {
    console: {
        info: jest.fn(),
        warn: jest.fn(),
    },
};

describe('Analyzer workspace discovery', () => {
    let parser;
    let workspace;

    beforeAll(async () => {
        await Parser.init();
        parser = new Parser();
        const language = await Parser.Language.load('assets/tree-sitter-q.wasm');
        parser.setLanguage(language);
    });

    beforeEach(() => {
        workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'vscode-q-analyser-'));
    });

    afterEach(() => {
        fs.rmSync(workspace, { recursive: true, force: true });
    });

    test('indexes q files outside src and ignores dependency directories', async () => {
        fs.mkdirSync(path.join(workspace, 'lib'));
        fs.writeFileSync(path.join(workspace, 'lib', 'example.q'), '\\d .demo\nhello:{[name] "hello ",name};\n');
        fs.mkdirSync(path.join(workspace, 'node_modules'));
        fs.writeFileSync(path.join(workspace, 'node_modules', 'ignored.q'), 'ignored:{42};\n');

        const analyzer = new Analyzer(parser, connection, URI.file(workspace).toString());
        await analyzer.analyzeWorkspace();

        expect(analyzer.search('.demo.hello').map(symbol => symbol.name)).toContain('.demo.hello');
        expect(analyzer.search('ignored').map(symbol => symbol.name)).not.toContain('ignored');
    });

    test('handles a missing workspace without leaving file matching uninitialized', async () => {
        const missing = path.join(workspace, 'missing');
        const analyzer = new Analyzer(parser, connection, URI.file(missing).toString());

        await expect(analyzer.analyzeWorkspace()).resolves.toBeUndefined();
        expect(Analyzer.matchFile(path.join(missing, 'example.q'))).toBe(false);
    });
});
