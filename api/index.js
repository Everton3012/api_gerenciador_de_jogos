'use strict';

// Handler serverless Vercel apontando para o bundle CJS gerado por `npm run build:vercel`
// (nest build preserva emitDecoratorMetadata + esbuild empacota módulos ESM do NestJS 12 em CJS puro)
const handlerModule = require('../dist/vercel.cjs');
const handler = handlerModule.default || handlerModule;

module.exports = handler;
