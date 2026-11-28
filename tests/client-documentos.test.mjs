import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeDocument,isValidDocument} from '../src/core/clientes/documentos.mjs';
test('CPF e CNPJ numéricos',()=>{assert.equal(isValidDocument('529.982.247-25','CPF'),true);assert.equal(isValidDocument('11.222.333/0001-81','CNPJ'),true);assert.equal(isValidDocument('52998224724','CPF'),false);});
test('CNPJ alfanumérico',()=>{assert.equal(normalizeDocument('12.abc.345/01de-35','CNPJ'),'12ABC34501DE35');assert.equal(isValidDocument('12.ABC.345/01DE-35','CNPJ'),true);assert.equal(isValidDocument('12.ABC.345/01DE-36','CNPJ'),false);});
test('documentos opcionais e entradas inválidas',()=>{assert.equal(isValidDocument('', 'CPF'),true);assert.equal(isValidDocument('00000000000','CPF'),false);assert.equal(isValidDocument('A52998224725','CPF'),false);assert.equal(isValidDocument('12ABC34501DE35!','CNPJ'),false);});
