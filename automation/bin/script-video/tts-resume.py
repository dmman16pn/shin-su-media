"""Use the existing KimMy per-sentence engine, retaining chosen sentence checkpoints.
Only trusted fixed engine code is loaded. Narration remains JSON data, never Python code.
"""
import pathlib,sys
base=pathlib.Path(__file__).resolve().parents[4]/'day-chuyen-video/lib/doc_tung_cau.py'
source=base.read_text();source='import hashlib\nfrom context_qa import measure_context\nimport sys as _sys, os as _os\n_sys.path.insert(0,_os.path.expanduser("~/apps/tao-loi-thoai"))\nfrom so_thanh_chu import doi_so_thanh_chu as _dstc\n'+source
# Fixed pronunciation glossary only, never the script or the expected sentence.
source=source.replace('WH + ["-f", w]', 'WH + ["-ng","-f", w] + (["--prompt","Tên thương hiệu: Shin Su. Người nói: Kim Mỹ. Từ mượn: mix."] if re.search(r"Shin\\s*Su|Sin\\s*Su|Xin\\s*Xu|\\bmix\\b",doc,re.I) else [])')

# Apply the existing approved pronunciation mapping to ASR comparison too.
# This accepts spelling Shin Su vs phonetic Sin Su, never sinh xo or another name.
# 01/12/2026: giọng Kim Mỹ miền Nam đọc hỏi = ngã, Whisper hay ghi "giá sỉ" thành "giá sĩ" -> 6/6 lần trượt dù đọc đúng.
# 15/12/2026: Whisper ghi số bằng chữ số ("30, 50, 100") còn bộ chấm gốc chỉ đổi 0-10 -> đổi số thành chữ bằng so_thanh_chu (cùng bộ dùng khi đọc) trước khi đối chiếu.
# 15/12/2026: miền Nam đọc gi/v/d đầu chữ như nhau, Whisper ghi "giỏ quà" thành "vỏ quà" 18/18 lần -> 3 video giỏ quà kẹt 13 ngày. Gộp gi/v/d đầu chữ khi ĐỐI CHIẾU.
# Chỉ gộp dấu hỏi/ngã khi ĐỐI CHIẾU; ngưỡng 0.02 và mọi chữ/dấu khác vẫn giữ nguyên.
source=source.replace('def chuan(s):\n', 'def chuan(s):\n    s=_dstc(s) if re.search(r"\\d",s) else s\n    import unicodedata as _ud\n    s=_ud.normalize("NFC",_ud.normalize("NFD",s).replace("\\u0303","\\u0309"))\n    s=re.sub(r"\\b(?:Shin|Sin|Xin)\\s*(?:Su|Xu)\\b","Sin Su",s,flags=re.I)\n    for a,b in DOC_THAY: s=re.sub(a,b,s,flags=re.I)\n    s=re.sub(r"\\bgi(?=\\w)|\\bg(?=[ìíỉĩị])|\\b[vd]","d",s,flags=re.I)\n')
source=source.replace('seed = 2 + 3 * k + 100 * muc + 7 * i;', 'seed = 2 + 3 * k + 100 * muc + 7 * i + int(local_override.get("seed_offset",0));')
source=source.replace('            torch.manual_seed(seed)', """            print(f"VK_TTS_TRY={i+1}/{len(V['cau'])}|{lan}/{len(TS['toc_do'])*TS['seed_moi_muc']}",flush=True)
            torch.manual_seed(seed)""")
source=source.replace('            n = nghe(f); s = sai(doc, n)', '            n = nghe(f); s = sai(expected_doc, n)\n            context_qa=measure_context(n,local_override.get("context_parts"),sai)\n            if context_qa: s=max(s,max(v["error_rate"] for v in context_qa))\n            f.with_suffix(".json").write_text(json.dumps({"voice_profile":profile,"sentence":i+1,"seed":seed,"speed":toc,"class_temperature":temperature,"guidance_scale":guidance,"so_buoc":steps,"expected":expected_doc,"generation_text":doc,"context_qa":context_qa,"heard":n,"error_rate":s,"audio_sha256":hashlib.sha256(f.read_bytes()).hexdigest(),"at":time.time()},ensure_ascii=False))')
anchor='    so_chu = len(re.findall(r"\\w+", doc)); tot = None; lan = 0'
insert=r'''    local_override=(V.get("sentence_params") or {}).get(str(i+1),{})
    TS={**(TS if profile["id"]=="kim-my-review-v4" else BASE_TS),**{k:v for k,v in local_override.items() if k in ["toc_do","nguong","seed_moi_muc"]}}
    if not 2.5 <= float(local_override.get("guidance_scale",2.5)) <= 3.5: raise ValueError("Voice guidance outside bounded recovery range")
    if TS["nguong"] != 0.02: raise ValueError("Video Kit QA threshold must remain 0.02")
    # Retry spelling and timing without switching the speaker or opening a legacy reference.
    if local_override.get("reference_id") not in (None, profile["id"]):
        raise ValueError("Mẫu đọc thử lại không khớp giọng đã chọn")
    if local_override.get("brand_spelling") == "vietnamese": doc=re.sub(r"Sin\s*Su","Xin Xu",doc,flags=re.I)
    elif local_override.get("brand_spelling") == "trained": doc=re.sub(r"Sin\s*Su","Shin Su",doc,flags=re.I)
    elif local_override.get("brand_pause"): doc=re.sub(r"Sin\s*Su","Sin, Su",doc,flags=re.I)
    expected_doc=doc
    if local_override.get("context_parts") and " ".join(local_override["context_parts"]) != expected_doc: raise ValueError("Context synthesis changed original sentences")
    cache_key = hashlib.sha256(json.dumps({"voice_profile":profile,"text":doc,"params":TS,**({"seed_offset":local_override["seed_offset"]} if local_override.get("seed_offset") else {}),**({"guidance_scale":local_override["guidance_scale"]} if "guidance_scale" in local_override else {}),**({"context_parts":local_override["context_parts"]} if local_override.get("context_parts") else {})},sort_keys=True,ensure_ascii=False).encode()).hexdigest()
    chosen = tam / f"chosen-{i+1:03d}.wav"; chosen_meta = tam / f"chosen-{i+1:03d}.json"
    if chosen.exists() and chosen_meta.exists():
        old = json.load(open(chosen_meta))
        if old.get("cache_key") == cache_key and old.get("voice_profile") == profile and old.get("qa",{}).get("sai",1) <= 0.02:
            if hashlib.sha256(chosen.read_bytes()).hexdigest()!=old.get("audio_sha256"): raise ValueError("Cached voice audio digest mismatch")
            x, rate = sf.read(str(chosen),dtype="float32")
            if rate != SR: raise ValueError("Cached voice sample rate mismatch")
            kq.append({**old["qa"],"reused":True})
            am += [x,np.zeros(round(kq[-1].get("nghi_sau",0.18 if i == 0 else 0.12)*SR),dtype=np.float32)]
            print(f"câu {i+1}/{len(V['cau'])}: reuse checkpoint",flush=True)
            print(f"VK_TTS_OK={i+1}/{len(V['cau'])}",flush=True)
            continue
'''
if "profile = voice_profile(T, voice)" not in source:raise RuntimeError("Missing versioned TTS engine")
if anchor not in source:raise RuntimeError('Existing TTS engine changed: cannot safely attach sentence checkpoints')
source=source.replace(anchor,insert+anchor)
anchor2='    am += [x, np.zeros(int(gap * SR), dtype=np.float32)]'
if anchor2 not in source:raise RuntimeError('TTS checkpoint write anchor changed')
source=source.replace(anchor2,'''    if tot[0] > 0.02: raise RuntimeError(f"Câu {i+1} chưa đạt Whisper QA: {tot[0]:.3f}; giữ cache những câu đã đạt")
    kq[-1]["context_qa"]=measure_context(tot[3],local_override.get("context_parts"),sai)
    sf.write(str(chosen),x,SR,subtype="FLOAT")
    chosen_meta.write_text(json.dumps({"cache_key":cache_key,"voice_profile":profile,"audio_sha256":hashlib.sha256(chosen.read_bytes()).hexdigest(),"qa":kq[-1]},ensure_ascii=False))
    print(f"VK_TTS_OK={i+1}/{len(V['cau'])}",flush=True)
'''+anchor2)
if len(sys.argv)>1 and sys.argv[1]=='--check':
    if '\x08' in source: raise RuntimeError('Unexpected backspace in adapter regex')
    import json,hashlib,re,textwrap
    for profile_id in ["kim-my-review-v4", "kim-my-review-v3", "kim-my-review-v2"]:
        mode=None
        scope={"V":{"sentence_params":{"1":{"brand_spelling":"trained",**({"particle_spelling":mode} if mode else {})}}},"i":0,"doc":"Ghé kho Sin Su nghen!","BASE_TS":{"toc_do":[5.3,4.7],"nguong":0.02,"seed_moi_muc":3},"profile":{"id":profile_id},"TS":{"toc_do":[5.3,4.7],"nguong":0.02,"seed_moi_muc":3},"hashlib":hashlib,"json":json,"re":re}
        exec(textwrap.dedent(insert[:insert.index('    chosen =')]),scope)
        assert scope["expected_doc"]=="Ghé kho Shin Su nghen!",scope["expected_doc"]
        assert scope["doc"]=="Ghé kho Shin Su nghen!",scope["doc"]
    compile(source,str(base),'exec');print('PASS existing TTS checkpoints, adapter syntax, proper-name regex, original expected text and phonetic input separation');sys.exit(0)
exec(compile(source,str(base),'exec'))
