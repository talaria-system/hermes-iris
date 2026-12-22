# Corta as vinhetas do Hermes & Íris a partir de ../musica/Primary_Evidence.mp3 (gerada no Gemini).
# Requer numpy, scipy e ffmpeg. A música tem 110 BPM exatos; os cortes seguem os compassos.
import json, os, subprocess, sys, wave
import numpy as np
from scipy.signal import butter, sosfilt
AQUI=os.path.dirname(os.path.abspath(__file__)); SR=48000; BAT=60/110; COMP=4*BAT; INI=.0455
bruto=subprocess.run(['ffmpeg','-v','error','-i',os.path.join(AQUI,'..','musica','Primary_Evidence.mp3'),'-f','f32le','-ar',str(SR),'-ac','2','-'],stdout=subprocess.PIPE,check=True).stdout
M=np.frombuffer(bruto,'<f4').reshape(-1,2).T.astype(float)
comp=lambda k: INI+k*COMP                              # início do compasso k, em segundos
def corte(a,b,entra=.004,sai=.01,curva=1.):
    y=M[:,int(round(a*SR)):int(round(b*SR))].copy(); n=y.shape[1]; i=np.arange(n)/SR
    return y*np.minimum(1,i/entra)*np.minimum(1,np.maximum(0,(n/SR-i)/sai))**curva
def laco(trechos,x=.012):                              # emenda trechos em sequência circular, com fusão curta
    n=[int(round((b-a)*SR)) for a,b in trechos]; k=int(x*SR); tot=sum(n); out=np.zeros((2,tot)); p=0; r=np.linspace(0,1,k)
    for (a,b),m in zip(trechos,n):
        s=int(round(a*SR)); y=M[:,s-k:s+m].copy(); y[:,:k]*=np.sqrt(r); y[:,-k:]*=np.sqrt(1-r)
        np.add.at(out,(slice(None),(p-k+np.arange(m+k))%tot),y); p+=m
    return out
def eq(y,grave,agudo,circ=True):
    z=np.hstack([y,y]) if circ else y; z=sosfilt(butter(2,grave,'high',fs=SR,output='sos'),z); z=sosfilt(butter(1,agudo,'low',fs=SR,output='sos'),z); return z[:,-y.shape[1]:]
nivel=lambda y: np.sqrt((y.mean(0)**2).mean())
g1=.12/nivel(corte(comp(8),comp(10)))                  # a levada fica no nível de vinheta
g2=.05/nivel(corte(comp(72),comp(76)))                # final mais contido, sobe junto com a trilha
S={
 # respiro das cordas, pausa e entrada da batida; a sobra some enquanto a trilha entra
 'abertura':   g1*corte(comp(7),comp(10)+.9,.35,.9,1.3),
 'cama':       g1*eq(laco([(comp(10),comp(16)),(comp(8),comp(10))]),110,3200),
 # chamada de percussão e golpe
 'destaque':   g1*corte(comp(24)-2*BAT,comp(24)+3.5*BAT,.02,1.25,1.6),
 'rapida':     g1*corte(comp(32)-.5*BAT-.006,comp(32)+1.5*BAT,.004,.6,1.6),
 'curiosidade':1.15*g1*corte(comp(4)-2*BAT,comp(4)+3*BAT,.05,1.1,1.5),
 'cama-final': g2*laco([(comp(72),comp(76))]),
 'encerramento': g2*corte(comp(76),172.2,.004,1.2),
}
for nome,y in S.items():
    a=np.abs(y); y=np.where(a<.6,y,np.sign(y)*(.6+.25*np.tanh((a-.6)/.25))); g=os.path.join(AQUI,nome+'_48.wav')
    with wave.open(g,'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((y.T*32767).round().astype('<i2').tobytes())
    subprocess.run(['ffmpeg','-v','error','-y','-i',g,'-ac','1','-ar','24000','-c:a','pcm_s16le',os.path.join(AQUI,nome+'.wav')],check=True)
    if '--estereo' not in sys.argv: os.remove(g)
json.dump({'origem':'../musica/Primary_Evidence.mp3','compasso':COMP,'sobraAbertura':.9,'cama':.2,'camaFinal':.36,
 'sobrepoe':{'destaque':.2,'rapida':.15,'curiosidade':.3}},open(os.path.join(AQUI,'mixagem.json'),'w'),indent=2)
