const groups = [
  [[3441072,2655111,3441107,3441126], 'A conexão de números existentes depende da habilitação da PLENIUM e das permissões avançadas da Meta. Aguarde a análise ou solicite suporte à PLENIUM.'],
  [[3441062,3441041,2655127,3441103,3441149,3441150,2655123,2655082], 'Verifique se o número pertence ao portfólio empresarial selecionado. Não remova vínculos existentes sem orientação da PLENIUM.'],
  [[3441045,3441077], 'O número ainda não atende aos critérios da Meta. Continue utilizando o WhatsApp Business e tente posteriormente.'],
  [[2655095,2655048,3441148,3441130], 'Verifique se o número está registrado no aplicativo WhatsApp Business ou escolha a modalidade de número novo.'],
  [[3441042], 'A Meta não disponibiliza esta modalidade para a região do número.'],
  [[2655093,3441091,3441049,3441079,3441030,3441095,2655094,3441065], 'O número possui registro ou vínculo anterior. Solicite análise da PLENIUM antes de desconectar qualquer serviço.'],
  [[3441047,3441104,3441061,3441106,3441060], 'Há um recurso comercial incompatível com esta integração. Solicite orientação antes de alterar a configuração atual.'],
  [[4563015], 'Atualize o aplicativo WhatsApp Business e tente novamente.'],
  [[3441055,3441093,3441145], 'A Meta ainda está processando uma alteração anterior. Aguarde a conclusão.'],
  [[2655084,2655086,3441056,3441100,3441146,3441147], 'Verifique a situação da conta empresarial no suporte da Meta.'],
  [[3441112,3441113,3441127,3441144], 'Solicite um novo QR code na janela oficial da Meta.'],
  [[3441151], 'Aguarde alguns minutos antes de solicitar outro QR code.'],
  [[3441152], 'A autorização exige controle total do portfólio empresarial selecionado.'],
  [[3441159,3441164,2593037,2593039], 'Não foi possível concluir a etapa na Meta. Tente novamente pela janela oficial; se persistir, solicite suporte.'],
];
export function metaOnboardingError(...values) {
  for (const value of values) {
    if (!(typeof value === 'number' || typeof value === 'string') || !/^\d{7}$/.test(String(value))) continue;
    const code = Number(value);
    const group = groups.find(([codes]) => codes.includes(code));
    if (group) return `Meta #${code}: ${group[1]}`;
  }
  return null;
}
