const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { test } = require('node:test');
const gulp = require('gulp');

test('the TypeScript task finishes writing JavaScript and usable source maps', async (t) => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'task-module-build-'));
    t.after(() => fs.rm(directory, { recursive: true, force: true }));
    await fs.mkdir(path.join(directory, 'src'));
    await fs.writeFile(path.join(directory, 'src', 'fixture.ts'), 'export const answer: number = 42;\n');
    await fs.writeFile(path.join(directory, 'tsconfig.json'), JSON.stringify({
        compilerOptions: { module: 'commonjs', target: 'es6', types: [], sourceMap: true },
        include: ['src/**/*.ts']
    }));
    const script = `
        const gulp = require(${JSON.stringify(require.resolve('gulp'))});
        require(${JSON.stringify(path.resolve(__dirname, '../gulpfile.js'))});
        gulp.series('ts')((error) => { if (error) { console.error(error); process.exitCode = 1; } });
    `;
    const child = spawn(process.execPath, ['-e', script], { cwd: directory });
    let output = '';
    child.stdout.on('data', (data) => { output += data; });
    child.stderr.on('data', (data) => { output += data; });
    const [code] = await once(child, 'close');
    assert.equal(code, 0, output);
    const javascript = await fs.readFile(path.join(directory, 'build/src/fixture.js'), 'utf8');
    assert.match(javascript, /sourceMappingURL=fixture.js.map/);
    const map = JSON.parse(await fs.readFile(path.join(directory, 'build/src/fixture.js.map'), 'utf8'));
    assert.ok(map.mappings.length > 0);
    assert.equal(map.sources[0], 'fixture.ts');
    assert.equal(map.sourcesContent[0], 'export const answer: number = 42;\n');
});

test('watching TypeScript still excludes node_modules with the updated watchers', { timeout: 5000 }, async (t) => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'task-module-watch-'));
    const previousDirectory = process.cwd();
    let watcher;
    t.after(async () => {
        if (watcher) await watcher.close();
        process.chdir(previousDirectory);
        await fs.rm(directory, { recursive: true, force: true });
    });
    await fs.mkdir(path.join(directory, 'node_modules'));
    const source = path.join(directory, 'source.ts');
    await fs.writeFile(source, 'before');
    process.chdir(directory);
    watcher = gulp.watch(['**/*.ts', '!node_modules/**'], { delay: 0 });
    await once(watcher, 'ready');
    const changes = [];
    watcher.on('all', (event, file) => changes.push(file));
    const changed = once(watcher, 'change');
    await fs.writeFile(source, 'after');
    await changed;
    await fs.writeFile(path.join(directory, 'node_modules', 'ignored.ts'), 'ignored');
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.deepEqual(changes, ['source.ts']);
});
