import subprocess,time,re,os
W=["RMF FM","RMF MAXX","Radio Zet","Radio Eska","Eska Rock","Antyradio","Polskie Radio Jedynka","Trójka","Radio Maryja","TOK FM","Radio Nowy Świat","Radio 357","Meloradio","Chilli Zet","VOX FM","Radio Plus","Radio Pogoda","Złote Przeboje","Radio Katowice","Dewuradio","BBC Radio 1","Radio Kolor"]
V=["pl_PL-gosia-medium","pl_PL-darkman-medium"]
for i,w in enumerate(W):
    for v in V:
        subprocess.run(["piper","-m",v+".onnx","-f",f"{i}-{v}.wav"],input=w.encode(),check=True,capture_output=True)
        subprocess.run(["ffmpeg","-y","-loglevel","error","-i",f"{i}-{v}.wav","-af","adelay=300,apad=pad_dur=0.8","-ar","16000","-ac","1",f"{i}-{v}-16.wav"],check=True)
P="RMF FM, Radio Zet, Radio Eska, Antyradio, TOK FM, Radio Maryja, Trójka, VOX FM, Meloradio."
n=lambda s:re.sub(r"[^a-ząćęłńóśźż0-9]","",s.lower())
for m in ["tiny-q5_1","base-q5_1","small-q5_1"]:
    for ac,prompt in ((0,""),(512,""),(512,P),(400,P)):
        ok=0;t=0;out=[]
        for i,w in enumerate(W):
            for v in V:
                a=time.time();r=subprocess.run(["w/b/bin/whisper-cli","-m",f"ggml-{m}.bin","-l","pl","-nt","-np","-t","2","-ac",str(ac),"-f",f"{i}-{v}-16.wav"]+(["--prompt",prompt] if prompt else []),capture_output=True,text=True);t+=time.time()-a
                x=r.stdout.strip().replace("\n"," ");g=n(x)==n(w);ok+=g
                if not g: out.append(f"{w} → {x}")
        print(f"\n### {m} ac={ac} prompt={bool(prompt)}: {ok}/{2*len(W)}  {t/2/len(W):.2f}s/szt.");print(" | ".join(out),flush=True)
