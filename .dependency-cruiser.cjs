module.exports = {
  forbidden: [
    { name: 'no-cycles', severity: 'error', from: {}, to: { circular: true } },
    { name: 'no-unresolved', severity: 'error', from: {}, to: { couldNotResolve: true } },
    {
      name: 'domain-purity',
      severity: 'error',
      from: { path: '/domain\\.ts$' },
      to: {
        path: '(application|infrastructure|client)\\.ts$|node_modules/(undici|ps-list)|^node:',
      },
    },
    {
      name: 'applications-use-ports',
      severity: 'error',
      from: { path: '/application\\.ts$' },
      to: { path: 'infrastructure|node_modules/(undici|ps-list)|^node:' },
    },
    ...['app', 'proxies', 'profiles', 'remote-browsers'].map((context) => ({
      name: `${context}-independence`,
      severity: 'error',
      from: { path: `^src/${context}/` },
      to: {
        path: `^src/(${['app', 'proxies', 'profiles', 'remote-browsers'].filter((c) => c !== context).join('|')})/`,
      },
    })),
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsConfig: { fileName: 'tsconfig.json' },
    tsPreCompilationDeps: true,
  },
};
