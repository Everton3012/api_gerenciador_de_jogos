'use strict';

// Handler serverless Vercel apontando para o bundle compilado pelo Nest CLI (mantém emitDecoratorMetadata e dist/i18n)
const handlerModule = require('../dist/vercel');
const handler = handlerModule.default || handlerModule;

module.exports = handler;
