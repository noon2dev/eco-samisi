import path from 'node:path';
import {PDFParse} from 'pdf-parse';
import mammoth from 'mammoth';

export async function extractUploadText(file){
 if(!file)throw Error('No file uploaded');
 const name=String(file.originalname||'upload'),extension=path.extname(name).toLowerCase(),mime=String(file.mimetype||'').toLowerCase();
 if(extension==='.txt'||mime==='text/plain')return{name,text:file.buffer.toString('utf8')};
 if(extension==='.pdf'||mime==='application/pdf'){
  const parser=new PDFParse({data:new Uint8Array(file.buffer)});
  try{const result=await parser.getText();return{name,text:String(result.text||'')};}
  finally{await parser.destroy();}
 }
 if(extension==='.docx'||mime==='application/vnd.openxmlformats-officedocument.wordprocessingml.document'){
  const result=await mammoth.extractRawText({buffer:file.buffer});return{name,text:String(result.value||'')};
 }
 throw Error('Unsupported file type. Upload PDF, DOCX, or TXT.');
}
