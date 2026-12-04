const T=require('../js/tms.js'), fs=require('fs');
const gl=T.bacaGL(JSON.parse(fs.readFileSync('/home/claude/tmswork/gl.json')));
const nr=T.bacaNeraca(JSON.parse(fs.readFileSync('/home/claude/tmswork/nr.json')));
const kk=JSON.parse(fs.readFileSync('/home/claude/tmswork/kk_values.json'));
console.log('GL baris',gl.baris.length,'periode',gl.periode,'kolom neraca',nr.kolom);
const kAgu=nr.kolom[0].i;
const sa={periode:'2026-08',akun:{},laba:nr.laba[kAgu]}; Object.keys(nr.akun).forEach(n=>sa.akun[n]=nr.akun[n][kAgu]);
const M=new T.Model({gl,saldoAwal:sa});
console.log('akun tak dikenal',M.akunTakDikenal);
// LR September vs kertas kerja
let selisih=0, n=0;
for (const [no,v] of Object.entries(kk.LR)) { const g=M.nilaiLR('2026-09',no); if (Math.abs(g-(v[1]||0))>1){selisih++; if(n++<8) console.log('LR beda',no,g,v[1]);} }
console.log('LR akun beda:',selisih,'dari',Object.keys(kk.LR).length);
const L=M.laporan('LR',[{p:'2026-09'}]).byLabel[0];
console.log('Laba bersih Sep',L['LABA(RUGI) BERSIH (After Tax)'],'(KK 2304489220.4)');
selisih=0;n=0;
for (const [no,v] of Object.entries(kk.NR)) { if(no==='LABA')continue; const g=M.nilaiNR('2026-09',no); if (Math.abs(g-(v[1]||0))>1){selisih++; if(n++<10) console.log('NR beda',no,g,v[1]);} }
console.log('NR akun beda:',selisih,'dari',Object.keys(kk.NR).length);
const N=M.laporan('NR',[{p:'2026-09'}]).byLabel[0];
console.log('Laba tahun ini',M.labaTahunIni('2026-09'),'KK',kk.NR.LABA[1]);
console.log('Jumlah Aktiva',N['Jumlah Aktiva'],'KK 93883837848.41 | Jml Kew+Ekuitas',N['Jumlah Kewajiban dan Ekuitas']);
