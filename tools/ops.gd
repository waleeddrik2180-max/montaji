extends RefCounted
## يطلع من نسخة الكمبيوتر آلاف عمليات القص العشوائية ونتيجتها، عشان نتأكد إن نسخة الجوال تطلع نفس الشي بالضبط
func run(_t: Node) -> void:
	var out := FileAccess.open(OS.get_cmdline_user_args()[2], FileAccess.WRITE)
	var r := RandomNumberGenerator.new()
	for s in 60:
		r.seed = s
		P.new_project(Vector2i(1080, 1920))
		P.media = {"a": {"path": "a", "type": "video", "dur": 20.0, "fps": 30.0, "w": 1920, "h": 1080, "wav": "x"}, "b": {"path": "b", "type": "video", "dur": 7.3, "fps": 60.0, "w": 1080, "h": 1920, "wav": "x"}, "i": {"path": "i", "type": "image", "dur": 0.0, "fps": 0.0, "w": 800, "h": 600}, "s": {"path": "s", "type": "audio", "dur": 5.0, "fps": 0.0, "w": 0, "h": 0, "wav": "x"}}
		for k in 45:
			var any: Dictionary = P.clips[r.randi() % P.clips.size()] if not P.clips.is_empty() else {}
			var t := snappedf(r.randf() * (P.duration() + 1.0), 0.001) + 0.0003  # عشان ما يطلع تعادل على هامش ٠٫٠٠١
			var op := []
			var pick := r.randi() % 16 if k > 6 else r.randi() % 4
			if any.is_empty():
				pick = 0
			match pick:
				0: op = ["add", ["a", "b", "i"][r.randi() % 3], t, "main"]
				1: op = ["add", ["a", "b", "i", "s"][r.randi() % 4], t, ["overlay", "audio"][r.randi() % 2]]
				2: op = ["text", t, snappedf(0.5 + r.randf() * 3.0, 0.01), false]
				3: op = ["text", t, snappedf(1.0 + r.randf() * 4.0, 0.01), true]
				4, 5, 6: op = ["split", t]
				7: op = ["select", any.id]
				8: op = ["delete", [any.id]]
				9: op = ["dup", [any.id, P.clips[r.randi() % P.clips.size()].id]]
				10, 11: op = ["trim", any.id, r.randf() < 0.5, snappedf(r.randf() * 4.0 - 2.0, 0.001)]
				12: op = ["speed", any.id, [0.5, 1.5, 2.0, 1.0][r.randi() % 4]]
				13: op = ["move", any.id, t]
				14: op = ["freeze", any.id, t]
				15: op = ["cut", any.id, snappedf(r.randf() * 6.0, 0.001), snappedf(r.randf() * 6.0 + 6.0, 0.001)] if r.randf() < 0.7 else ["undo"]
			_do(op)
			out.store_line(JSON.stringify({"seed": s, "op": op, "after": JSON.parse_string(P.snapshot()), "sel": P.picked}, "", false, true))
	print("ops done")

func _do(op: Array) -> void:
	match op[0]:
		"add": P.add_media(P.media[op[1]], op[2], op[3])
		"text":
			var pr := {"text": "واحد اثنين ثلاثة", "size": 90}
			if op[3]:
				pr.auto = true
				pr.words = []
				for i in 3:
					pr.words.append({"w": ["واحد", "اثنين", "ثلاثة"][i], "t": i * op[2] / 3.0, "d": op[2] / 3.0})
			P.add_text(op[1], pr, op[2])
		"split": P.split_at(op[1])
		"select": P.select(op[1])
		"delete": P.delete(op[1])
		"dup": P.duplicate_clips(op[1])
		"trim":
			P.mark()
			P.trim_anchored(P.get_clip(op[1]), op[2], op[3])
			P.touch()
		"speed":
			if P.get_clip(op[1]).has("speed"):
				P.mark()
				P.set_speed([P.get_clip(op[1])], op[2])
				P.touch()
		"move":
			if P.get_clip(op[1]).kind == "main":
				P.mark()
				P.move_main([P.get_clip(op[1])], op[2])
				P.touch()
		"freeze":
			if P.get_clip(op[1]).kind in ["main", "overlay"]:
				P.freeze(P.get_clip(op[1]), op[2], P.media.i)
		"cut":
			if P.get_clip(op[1]).kind == "main":
				P.cut_ranges({op[1]: [[op[2], op[3]]]})
		"undo": P.undo()
