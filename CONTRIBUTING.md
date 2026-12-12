# Contributing

Use Node 24. Install the locked development dependencies, then run the checks from this repository.

```sh
npm ci
npm run lint
npm test
npm run build
npm run test:package
npm pack
```

The tests simulate browser and provider behavior without live accounts. The build emits JavaScript
and declarations in `dist/`. To try a change in a separate React app, install the tarball produced
by `npm pack` with `npm install --save-dev /path/to/devalparikh-point-review-0.2.0.tgz`.
