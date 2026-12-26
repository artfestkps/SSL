// Populate a new, empty installation with the names supplied by the organiser.
const fs=require('fs'), path=require('path'), crypto=require('crypto');
const file=path.join(__dirname,'data.json');
const db=JSON.parse(fs.readFileSync(file));
if(db.teams.length||db.players.length) throw Error('Setup stopped: teams or players already exist. Existing data was not changed.');
const token=()=>crypto.randomBytes(24).toString('hex');
const captains=['Abdul Hakkeem','Zakarriyya','Ansas','Hisham','Faris','Najmudheen','Farhan','Munavvir P'];
const names=`Raees MK
Irfan P
Khalid C
Baheej KT
Abdul Hakkeem
Badusha C
Munavvir P
Swalih Venkulam
Shareef MK
Favas A
Shahin Pk
Swalih Cherushola
Haseeb
Zakarriyya
Hussain
Favas C
Najmudheen
Sabith
Juvaid
Dhilshan
Fadhi
Siyad
Iqbal TT
Farhan
Ansas
Salman Koomanna
Shakir T
Marakkar Sinan
Asim
Adil C
Afsal Vga
Ameer C
Swalih Manammal
Hisham
Junaid P
Jiyad
Irshad
Ajzal
Arshad
Faris
Afsal Melmuri
Shakeeb
Anas An
Majeed
Anshif
Ramil
Sahal K
Adil Samnas
Ismaeel`.split('\n');
db.teams=captains.map(name=>({id:token(),secret:token(),name:`Team ${name}`,budget:1000,squad:[name]}));
db.players=names.filter(name=>!captains.includes(name)).map(name=>({id:token(),name,photo:'',status:'available'}));
fs.writeFileSync(file,JSON.stringify(db,null,2));
console.log(`Set up ${db.teams.length} teams and ${db.players.length} auction players.`);
