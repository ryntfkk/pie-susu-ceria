export type ThermalImage={width:number;height:number;data:Uint8ClampedArray};
export const THERMAL_WIDTH=384;
const ROW_BYTES=THERMAL_WIDTH/8,STRIPE_ROWS=128;
const START=[0x1b,0x40,0x1b,0x61,0]; // Initialize, then left align.
const FEED=[0x1b,0x64,3];

/** Native 384-dot ESC/POS raster, without PDF scaling, cut, or cash-drawer commands.
 * GS v 0 mode 0 uses horizontal bytes and vertical dots, MSB first.
 * https://download4.epson.biz/sec_pubs/pos/reference_en/escpos/gs_lv_0.html
 */
export function encodeThermalRaster(image:ThermalImage):Uint8Array{
 const {width,height,data}=image;
 if(width!==THERMAL_WIDTH||!Number.isInteger(height)||height<1||height>30000)
  throw Error('Gambar thermal harus selebar 384 piksel dan tinggi 1–30000 piksel.');
 if(!(data instanceof Uint8ClampedArray)||data.length!==width*height*4)
  throw Error('Data gambar thermal tidak lengkap.');
 const stripes=Math.ceil(height/STRIPE_ROWS);
 const output=new Uint8Array(START.length+stripes*8+height*ROW_BYTES+FEED.length);
 output.set(START);let offset=START.length;
 for(let top=0;top<height;top+=STRIPE_ROWS){
  const rows=Math.min(STRIPE_ROWS,height-top);
  output.set([0x1d,0x76,0x30,0,ROW_BYTES&255,ROW_BYTES>>8,rows&255,rows>>8],offset);offset+=8;
  for(let y=top;y<top+rows;y++){
   for(let x=0;x<width;x+=8){
    let packed=0;
    for(let bit=0;bit<8;bit++){
     const i=(y*width+x+bit)*4,alpha=data[i+3];
     // Composite transparency on white before thresholding. Integer arithmetic
     // makes gray 128 consistently white and gray 127 consistently black.
     const luminance=(299*data[i]+587*data[i+1]+114*data[i+2])*alpha+255000*(255-alpha);
     if(luminance<128000*255)packed|=0x80>>bit;
    }
    output[offset++]=packed;
   }
  }
  // GS v 0 advances by its raster height; adding LF here would create stripe gaps.
 }
 output.set(FEED,offset);return output;
}

/** Small user-triggered paper test: ASCII identity plus a full-width outlined bar. */
export function thermalTestReceipt():Uint8Array{
 const height=32,data=new Uint8ClampedArray(THERMAL_WIDTH*height*4);data.fill(255);
 for(let y=0;y<height;y++)for(let x=0;x<THERMAL_WIDTH;x++){
  if(y<2||y>=height-2||x<2||x>=THERMAL_WIDTH-2){const i=(y*THERMAL_WIDTH+x)*4;data[i]=data[i+1]=data[i+2]=0;}
 }
 const label=new TextEncoder().encode('CERIA - TES PRINTER\n58 mm / 384 dot\nGaris harus utuh kiri-kanan\n');
 const raster=encodeThermalRaster({width:THERMAL_WIDTH,height,data});
 const output=new Uint8Array(START.length+label.length+raster.length);
 output.set(START);output.set(label,START.length);output.set(raster,START.length+label.length);return output;
}
