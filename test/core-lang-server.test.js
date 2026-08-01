import { TextDocument } from 'vscode-languageserver-textdocument';
import { URI } from 'vscode-uri';
import Parser from 'web-tree-sitter';

jest.mock('../src/server/util/build-in-fs', () => ({
    buildInFs: [],
    buildInFsSigs: '',
}));

const Analyzer = require('../src/server/modules/analyser').default;
const LangServer = require('../src/server/lang-server').default;

const analyzerConnection = {
    console: {
        info: jest.fn(),
        warn: jest.fn(),
    },
};

describe('LangServer semantic handlers', () => {
    let parser;
    let analyzer;
    let server;
    let sendDiagnostics;

    beforeAll(async () => {
        await Parser.init();
        parser = new Parser();
        const language = await Parser.Language.load('assets/tree-sitter-q.wasm');
        parser.setLanguage(language);
    });

    beforeEach(() => {
        analyzer = new Analyzer(parser, analyzerConnection, URI.file('/tmp').toString());
        sendDiagnostics = jest.fn();
        server = Object.create(LangServer.prototype);
        server.analyzer = analyzer;
        server.connection = { sendDiagnostics };
        server.buildInFsRef = [];
        server.hoverMap = new Map();
    });

    test('publishes parser and formatting diagnostics together', () => {
        const uri = URI.file('/tmp/malformed-change.q').toString();
        const document = TextDocument.create(uri, 'q', 1, 'broken:{[x] x+1\n)');

        server.onDidChangeContent({ document });

        expect(sendDiagnostics).toHaveBeenCalledTimes(1);
        const published = sendDiagnostics.mock.calls[0][0];
        expect(published.uri).toBe(uri);
        expect(published.diagnostics).toEqual(expect.arrayContaining([
            expect.objectContaining({
                message: 'Failed to parse expression',
                source: 'q-lang-server',
            }),
            expect.objectContaining({
                message: 'require a space before )',
                source: 'q-lang-server',
            }),
        ]));
    });

    test('serves user-defined hover without a prepareOnHover notification', async () => {
        const uri = URI.file('/tmp/standalone-hover.q').toString();
        const source = [
            '\\d .demo',
            'hello:{[name] "hello ",name};',
            '\\d .',
            '.demo.hello["q"]',
        ].join('\n');
        analyzer.analyzeDoc(uri, TextDocument.create(uri, 'q', 1, source));

        const hover = await server.onHover({
            textDocument: { uri },
            position: { line: 3, character: 5 },
        });

        expect(hover).toEqual({
            contents: {
                language: 'q',
                value: '/ .demo.hello[name]\nhello:{[name] "hello ",name}',
            },
        });
    });
});
