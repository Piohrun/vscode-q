import fs from 'graceful-fs';
import os from 'os';
import path from 'path';
import { TextDocument } from 'vscode-languageserver-textdocument';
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

describe('Analyzer language intelligence', () => {
    let parser;

    beforeAll(async () => {
        await Parser.init();
        parser = new Parser();
        const language = await Parser.Language.load('assets/tree-sitter-q.wasm');
        parser.setLanguage(language);
    });

    test('reports parser errors and missing syntax with a stable source', () => {
        const uri = URI.file('/tmp/malformed.q').toString();
        const analyzer = new Analyzer(parser, connection, URI.file('/tmp').toString());
        const diagnostics = analyzer.analyzeDoc(
            uri,
            TextDocument.create(uri, 'q', 1, 'broken:{[x] x+;'),
        );

        expect(diagnostics.length).toBeGreaterThan(0);
        expect(diagnostics.every(diagnostic => diagnostic.source === 'q-lang-server')).toBe(true);
        expect(diagnostics.map(diagnostic => diagnostic.message)).toContain(
            'Syntax error: expected "}" somewhere in the file',
        );
    });

    test('reports newline separators without losing their diagnostic source', () => {
        const uri = URI.file('/tmp/missing-separator.q').toString();
        const analyzer = new Analyzer(parser, connection, URI.file('/tmp').toString());
        const diagnostics = analyzer.analyzeDoc(
            uri,
            TextDocument.create(uri, 'q', 1, 'a:1\nb:2'),
        );

        expect(diagnostics).toContainEqual(expect.objectContaining({
            message: 'Missing a semicolon',
            source: 'q-lang-server',
        }));
    });

    test('provides source-backed hover for a qualified namespace function', () => {
        const uri = URI.file('/tmp/namespaced.q').toString();
        const analyzer = new Analyzer(parser, connection, URI.file('/tmp').toString());
        const source = [
            '\\d .demo',
            'hello:{[name] "hello ",name};',
            '\\d .',
            '.demo.hello["q"]',
        ].join('\n');
        analyzer.analyzeDoc(uri, TextDocument.create(uri, 'q', 1, source));

        const word = analyzer.wordAtPoint(uri, 3, 5);
        expect(word?.text).toBe('.demo.hello');
        expect(analyzer.getHoverByUriWord(uri, word)).toBe(
            '/ .demo.hello[name]\nhello:{[name] "hello ",name}',
        );
    });
});
