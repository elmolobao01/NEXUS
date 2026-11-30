export function normalizeDocument(value, type) {
  const text = String(value ?? '').trim();
  return type === 'CNPJ' ? text.toUpperCase().replace(/[.\/\-\s]/g, '') : type === 'CPF' ? text.replace(/[.\-\s]/g, '') : text.replace(/\D/g, '');
}
export function isValidDocument(value, type) {
  if (!['CPF','CNPJ','Outro'].includes(type)) return false;
  if (!String(value ?? '').trim()) return true;
  const doc = normalizeDocument(value,type);
  if (type === 'Outro') return !!doc;
  if (type === 'CPF') {
    if (!/^\d{11}$/.test(doc) || /^(\d)\1{10}$/.test(doc)) return false;
    for (let n=9;n<=10;n++) {
      const sum = [...doc.slice(0,n)].reduce((s,c,i)=>s+Number(c)*(n+1-i),0);
      if ((sum*10%11)%10 !== Number(doc[n])) return false;
    }
    return true;
  }
  if (!/^[A-Z0-9]{12}\d{2}$/.test(doc) || /^(\d)\1{13}$/.test(doc)) return false;
  const digit = base => {
    const sum = [...base].reverse().reduce((s,c,i)=>s+(c.charCodeAt(0)-48)*(2+i%8),0);
    return sum%11<2?0:11-sum%11;
  };
  const base=doc.slice(0,12), first=digit(base);
  return doc.slice(12)===`${first}${digit(base+first)}`;
}

export function isRequiredDocument(value,type) { return ['CPF','CNPJ'].includes(type) && !!String(value ?? '').trim() && isValidDocument(value,type); }
