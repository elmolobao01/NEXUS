export function formatCommercialPhone(value) {
 const digits=String(value??'').trim();
 if(!/^\d{7,15}$/.test(digits)) return {label:'Número indisponível ou inválido',href:null};
 const br=/^55(\d{2})(\d{4,5})(\d{4})$/.exec(digits);
 return {label:br?`+55 (${br[1]}) ${br[2]}-${br[3]}`:`+${digits}`,href:`https://wa.me/${digits}`};
}
