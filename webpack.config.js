//@ts-check

'use strict';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const path = require('path');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const fs = require('fs');

/**
 * web-tree-sitter resolves its runtime relative to the emitted server bundle.
 * VS Code extension packaging used to provide this file indirectly, but the
 * standalone language-server entrypoint does not. Copy it on every build so
 * `node dist/server.js --stdio` is self-contained and deterministic.
 */
class CopyTreeSitterRuntimePlugin {
    apply(compiler) {
        compiler.hooks.afterEmit.tap('CopyTreeSitterRuntimePlugin', () => {
            const source = require.resolve('web-tree-sitter/tree-sitter.wasm');
            const target = path.resolve(__dirname, 'dist/tree-sitter.wasm');
            fs.copyFileSync(source, target);
        });
    }
}

const conf = {
    node: {
        __dirname: false,
        __filename: false,
    },

    devtool: 'source-map',

    module: {
        rules: [
            {
                test: /\.ts$/,
                exclude: /node_modules/,
                use: [
                    {
                        loader: 'ts-loader',
                        options: {
                            compilerOptions: {
                                sourceMap: true,
                            },
                        },
                    },
                ],
            },
        ],
    },
};


const clientConf = {
    ...conf,
    name: 'client',
    target: 'node',
    entry: {
        client: './src/client/client.ts',
    },
    output: {
        path: path.resolve(__dirname, 'dist'),
        filename: 'client.js',
        libraryTarget: 'commonjs2',
    },
    externals: {
        vscode: 'commonjs vscode',
        'node:path': 'path',
        'node:os': 'os',
        'node:process': 'process',
    },
    resolve: {
        extensions: ['.ts', '.js'],
    },
};

const serverConf = {
    ...conf,
    name: 'server',
    target: 'node',
    entry: {
        server: './src/server/server.ts',
    },
    output: {
        path: path.resolve(__dirname, 'dist'),
        filename: 'server.js',
        libraryTarget: 'commonjs2',
    },
    externals: {
        vscode: 'commonjs vscode',
    },
    resolve: {
        extensions: ['.ts', '.js'],
    },
    plugins: [new CopyTreeSitterRuntimePlugin()],
};

const qConsoleRendererConf = {
    ...conf,
    name: 'renderer',
    entry: './src/renderer/index.tsx',
    output: {
        path: path.resolve(__dirname, 'dist'),
        filename: 'renderer.js',
        libraryTarget: 'module',
    },
    resolve: {
        extensions: ['.ts', '.tsx', '.css', '.js', '.jsx'],
        alias: {
            'react': 'preact/compat',
            'react-dom/test-utils': 'preact/test-utils',
            'react-dom': 'preact/compat',
        }
    },
    experiments: {
        outputModule: true,
    },
    module: {
        rules: [
            {
                test: /\.tsx?$/,
                exclude: /node_modules/,
                loader: 'ts-loader',
                options: {
                    configFile: 'src/renderer/tsconfig.json',
                    transpileOnly: true,
                },
            },
            {
                test: /\.css$/,
                use: [
                    'style-loader',
                    {
                        loader: 'css-loader',
                        options: {
                            esModule: false,
                            importLoaders: 1,
                            modules: true,
                        },
                    },
                ],
            },
        ],
    },
};

module.exports = [clientConf, serverConf, qConsoleRendererConf];
