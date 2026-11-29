(function () {
  var $ = function (id) { return document.getElementById(id); };
  var method = "flat";
  var lastText = "";
  var lastData = null;
  var feeChip = false;    // the quick ₱50 button
  var DEFAULT_FEE = 50;
  var customTerm = false;
  var loanChip = 10000;   // value of the quick-pick button, null once the user types their own
  var rateChip = 7;
  var DEFAULT_LOAN = 10000, DEFAULT_RATE = 7;

  var fmt = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", minimumFractionDigits: 2 });
  function money(n) { return fmt.format(n); }
  function r2(n) { return Math.round(n * 100) / 100; }
  function pct(n) { return n.toFixed(2) + "%"; }
  function shortMoney(n) {
    return isNaN(n) ? "-" : "₱" + n.toLocaleString("en-PH", { maximumFractionDigits: 2 });
  }

  function todayISO() {
    var t = new Date();
    return t.getFullYear() + "-" + String(t.getMonth() + 1).padStart(2, "0") + "-" + String(t.getDate()).padStart(2, "0");
  }
  $("startDate").value = todayISO();

  function addMonths(isoDate, n) {
    var p = isoDate.split("-");
    var y = +p[0], m = +p[1] - 1, d = +p[2];
    var target = new Date(y, m + n, 1);
    var last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    target.setDate(Math.min(d, last));
    return target;
  }
  var dateFmt = new Intl.DateTimeFormat("en-PH", { year: "numeric", month: "short", day: "numeric" });

  function buildSchedule(loan, months, rate, kind) {
    var rows = [];
    var rem = loan;
    var i, interest, principal, payment;

    if (kind === "flat") {
      var totalInt = r2(loan * rate * months);
      var basePay = r2((loan + totalInt) / months);
      var baseInt = r2(totalInt / months);
      var intLeft = totalInt;
      for (i = 1; i <= months; i++) {
        if (i === months) {
          interest = r2(intLeft);
          principal = r2(rem);
        } else {
          interest = baseInt;
          principal = r2(basePay - interest);
        }
        payment = r2(principal + interest);
        intLeft = r2(intLeft - interest);
        rem = r2(rem - principal);
        if (rem < 0) rem = 0;
        rows.push({ n: i, payment: payment, interest: interest, principal: principal, balance: rem });
      }
    } else {
      var pay;
      if (rate === 0) pay = r2(loan / months);
      else pay = r2(loan * rate / (1 - Math.pow(1 + rate, -months)));
      for (i = 1; i <= months; i++) {
        interest = r2(rem * rate);
        if (i === months) principal = r2(rem);
        else principal = r2(pay - interest);
        payment = r2(principal + interest);
        rem = r2(rem - principal);
        if (rem < 0) rem = 0;
        rows.push({ n: i, payment: payment, interest: interest, principal: principal, balance: rem });
      }
    }
    return rows;
  }

  // Monthly rate r where PV of payments equals the net amount released
  function effectiveRate(net, rows) {
    if (net <= 0 || !rows.length) return 0;
    function pv(r) {
      var s = 0;
      for (var i = 0; i < rows.length; i++) s += rows[i].payment / Math.pow(1 + r, i + 1);
      return s;
    }
    var lo = 0, hi = 5;
    if (pv(0) <= net) return 0;
    for (var k = 0; k < 80; k++) {
      var mid = (lo + hi) / 2;
      if (pv(mid) > net) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  }

  function currentLoan() { return loanChip !== null ? loanChip : parseFloat($("loanAmount").value); }
  function currentRate() { return rateChip !== null ? rateChip : parseFloat($("interestRate").value); }

  // ---------- Collapsible steps ----------
  var visited = { 1: true };
  function setOpen(n, open) {
    $("step" + n).classList.toggle("is-open", open);
    $("head" + n).setAttribute("aria-expanded", String(open));
    $("step" + n + "Body").setAttribute("aria-hidden", String(!open));
    $("step" + n + "Body").inert = !open;
    if (open) visited[n] = true;
  }
  function commit(n) {
    setOpen(n, false);
    if (n < 4 && !visited[n + 1]) setOpen(n + 1, true);
  }
  function commitIfValid(n, delay) {
    var run = function () { if (!$("error").textContent) commit(n); };
    if (delay) setTimeout(run, delay); else run();
  }
  [1, 2, 3, 4].forEach(function (n) {
    $("head" + n).addEventListener("click", function () {
      setOpen(n, !$("step" + n).classList.contains("is-open"));
    });
  });

  function updateHeads(loan, months, rate, d) {
    $("val1").textContent = shortMoney(loan);
    $("val2").textContent = isNaN(months) ? "-" : months + (months === 1 ? " month" : " months");
    $("val3").textContent = isNaN(rate) ? "-" : rate + "% / month";
    var label = "-";
    if (d) {
      var p = d.split("-");
      label = d === todayISO() ? "Today" : dateFmt.format(new Date(+p[0], +p[1] - 1, +p[2]));
    }
    $("val4").textContent = label;
    $("loanChip").setAttribute("aria-pressed", String(loanChip !== null));
    document.querySelectorAll("#ratePresets button").forEach(function (b) {
      b.setAttribute("aria-pressed", String(rateChip !== null && +b.dataset.rate === rateChip));
    });
    $("todayBtn").setAttribute("aria-pressed", String(d === todayISO()));
  }

  function showError(msg) {
    $("error").textContent = msg;
    ["loanAmount", "months", "interestRate", "feeAmount"].forEach(function (id) {
      $(id).removeAttribute("aria-invalid");
    });
  }

  function setActionsEnabled(on) {
    ["dock", "genBorrowerBtn", "genImgBtn"].forEach(function (id) { $(id).disabled = !on; });
  }

  function clearResults() {
    $("monthlyPayment").textContent = money(0);
    $("totalInterest").textContent = money(0);
    $("totalPayment").textContent = money(0);
    $("feeShown").textContent = money(0);
    $("effRate").textContent = pct(0);
    $("termSub").textContent = "";
    $("barP").style.width = "0"; $("barI").style.width = "0"; $("barF").style.width = "0";
    $("lgP").textContent = ""; $("lgI").textContent = ""; $("lgF").textContent = "";
    lastText = "";
    lastData = null;
    setActionsEnabled(false);
  }

  function calculate() {
    var loan = currentLoan();
    var months = parseInt($("months").value, 10);
    var rate = currentRate();
    var feeIn = currentFee();
    var d = $("startDate").value;
    updateHeads(loan, months, rate, d);

    var msg = "", bad = null;
    if (isNaN(loan) || loan <= 0) { msg = "Enter a loan amount greater than 0."; bad = "loanAmount"; }
    else if (isNaN(months) || months < 1 || months > 120) { msg = "Enter a term between 1 and 120 months."; bad = "months"; }
    else if (isNaN(rate) || rate < 0) { msg = "Enter an interest rate of 0 or more."; bad = "interestRate"; }
    else if (!d) { msg = "Pick a start date."; bad = "startDate"; }
    else if (feeIn < 0 || feeIn >= loan) { msg = "The admin fee must be 0 or more, and less than the loan."; bad = "feeAmount"; }

    if (msg) {
      clearResults();
      $("error").textContent = msg;
      $(bad).setAttribute("aria-invalid", "true");
      return;
    }
    showError("");
    setActionsEnabled(true);

    var mr = rate / 100;
    var rows = buildSchedule(loan, months, mr, method);
    var fee = r2(feeIn);
    var regularPay = rows[0].payment;
    var samePay = rows.every(function (r) { return Math.abs(r.payment - regularPay) < 0.011; });
    var lastPay = rows[rows.length - 1].payment;
    // The admin fee is charged once, with the first month's payment
    if (fee > 0) { rows[0].payment = r2(rows[0].payment + fee); rows[0].fee = fee; }

    var totalInterest = 0, totalPayment = 0, totalPrincipal = 0;
    rows.forEach(function (r) {
      totalInterest += r.interest; totalPayment += r.payment; totalPrincipal += r.principal;
    });
    totalInterest = r2(totalInterest); totalPayment = r2(totalPayment); totalPrincipal = r2(totalPrincipal);

    var firstPay = regularPay;
    var eff = effectiveRate(loan, rows) * 100;

    $("monthlyPayment").textContent = money(firstPay);
    $("termSub").textContent = samePay ? ("for " + months + (months === 1 ? " month" : " months")) :
      ("for " + months + " months (last payment " + money(lastPay) + ")");
    $("totalInterest").textContent = money(totalInterest);
    $("totalPayment").textContent = money(totalPayment);
    $("feeShown").textContent = money(fee);
    $("feeRow").style.display = fee > 0 ? "" : "none";
    $("effRate").textContent = pct(eff) + " / mo";

    var cost = totalPrincipal + totalInterest + fee;
    var wp = cost ? totalPrincipal / cost * 100 : 0;
    var wi = cost ? totalInterest / cost * 100 : 0;
    var wf = cost ? fee / cost * 100 : 0;
    $("barP").style.width = wp + "%";
    $("barI").style.width = wi + "%";
    $("barF").style.width = wf + "%";
    $("lgP").textContent = money(totalPrincipal) + " (" + wp.toFixed(1) + "%)";
    $("lgI").textContent = money(totalInterest) + " (" + wi.toFixed(1) + "%)";
    $("lgF").textContent = money(fee) + " (" + wf.toFixed(1) + "%)";
    $("lgFWrap").style.display = fee > 0 ? "" : "none";
    $("barF").style.display = fee > 0 ? "" : "none";

    var methodName = method === "flat" ? "flat rate" : "reducing balance";
    var offset = parseInt($("firstPay").value, 10) || 0;

    lastData = {
      loan: loan, months: months, rate: rate, methodName: methodName, rows: rows,
      totalInterest: totalInterest, totalPayment: totalPayment, totalPrincipal: totalPrincipal,
      fee: fee, eff: eff, firstPay: firstPay, startDate: d, offset: offset
    };

    lastText = "Loan: " + money(loan) + " for " + months + " months at " + rate + "% per month (" + methodName + ")\n" +
      "Monthly payment: " + money(firstPay) + "\n" +
      "Total interest: " + money(totalInterest) + "\n" +
      "Total repayment: " + money(totalPayment) +
      (fee > 0 ? "\nAdmin fee (one-time, added to month 1): " + money(fee) : "") +
      "\nEffective rate: " + pct(eff) + " per month";
  }

  // ---------- Step 1: loan ----------
  $("loanChip").addEventListener("click", function () {
    loanChip = DEFAULT_LOAN;
    $("loanAmount").value = "";
    calculate();
    commit(1);
  });
  $("loanAmount").addEventListener("input", function () { loanChip = null; calculate(); });

  // ---------- Step 2: months ----------
  function syncPresets() {
    var m = parseInt($("months").value, 10);
    var presetHit = false;
    document.querySelectorAll("#termPresets button[data-months]").forEach(function (b) {
      var on = !customTerm && +b.dataset.months === m;
      if (on) presetHit = true;
      b.setAttribute("aria-pressed", String(on));
    });
    if (!presetHit) customTerm = true;
    $("customTermBtn").setAttribute("aria-pressed", String(customTerm));
    $("customTermWrap").hidden = !customTerm;
  }
  document.querySelectorAll("#termPresets button[data-months]").forEach(function (b) {
    b.addEventListener("click", function () {
      customTerm = false;
      $("months").value = b.dataset.months;
      syncPresets();
      calculate();
      commit(2);
    });
  });
  $("customTermBtn").addEventListener("click", function () {
    customTerm = true;
    syncPresets();
    $("months").focus();
    $("months").select();
  });
  $("months").addEventListener("input", function () { calculate(); });

  // ---------- Step 3: rate ----------
  document.querySelectorAll("#ratePresets button").forEach(function (b) {
    b.addEventListener("click", function () {
      rateChip = +b.dataset.rate;
      $("interestRate").value = "";
      calculate();
      commit(3);
    });
  });
  $("interestRate").addEventListener("input", function () { rateChip = null; calculate(); });

  // ---------- Step 4: date ----------
  $("todayBtn").addEventListener("click", function () {
    $("startDate").value = todayISO();
    calculate();
    commit(4);
  });
  $("startDate").addEventListener("input", calculate);

  // Typed values close their step on Enter, or shortly after the field loses focus
  [["loanAmount", 1], ["months", 2], ["interestRate", 3], ["startDate", 4]].forEach(function (p) {
    $(p[0]).addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); this.blur(); commitIfValid(p[1], 0); }
    });
    $(p[0]).addEventListener("change", function () {
      if (this.value !== "") commitIfValid(p[1], 250);
    });
  });

  $("firstPay").addEventListener("change", calculate);

  // ---------- Options ----------
  function currentFee() {
    if (feeChip) return DEFAULT_FEE;
    var v = parseFloat($("feeAmount").value);
    return isNaN(v) ? 0 : v;
  }
  function syncFeeChip() { $("feeChip").setAttribute("aria-pressed", String(feeChip)); }
  $("feeChip").addEventListener("click", function () {
    feeChip = !feeChip;
    if (feeChip) $("feeAmount").value = "";
    syncFeeChip();
    calculate();
  });
  $("feeAmount").addEventListener("input", function () { feeChip = false; syncFeeChip(); calculate(); });

  document.querySelectorAll("#methodToggle button").forEach(function (b) {
    b.addEventListener("click", function () {
      method = b.dataset.method;
      document.querySelectorAll("#methodToggle button").forEach(function (x) {
        x.setAttribute("aria-pressed", String(x === b));
      });
      calculate();
    });
  });

  // ---------- Copy summary ----------
  $("copyBtn").addEventListener("click", function () {
    var status = $("copyStatus");
    if (!lastText) { status.textContent = "Nothing to copy yet."; return; }
    function done(ok) {
      status.textContent = ok ? "Summary copied." : "Copy is blocked here. Select and copy the summary text instead.";
      setTimeout(function () { status.textContent = ""; }, 3000);
    }
    function fallback() {
      try {
        var ta = document.createElement("textarea");
        ta.value = lastText;
        ta.style.position = "fixed"; ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand("copy");
        document.body.removeChild(ta);
        done(ok);
      } catch (e) { done(false); }
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(lastText).then(function () { done(true); }, fallback);
      } else { fallback(); }
    } catch (e) { fallback(); }
  });

  // ---------- Modals ----------
  var stack = [];
  function openModal(el, from) {
    el._opener = from || null;
    el.hidden = false;
    document.body.classList.add("modal-open");
    stack.push(el);
    var card = el.querySelector(".modal-card");
    card.scrollTop = 0;
    (el.querySelector("[data-focus]") || el.querySelector(".close-btn")).focus();
  }
  function closeModal(el) {
    el.hidden = true;
    stack = stack.filter(function (x) { return x !== el; });
    if (!stack.length) document.body.classList.remove("modal-open");
    if (el._opener && el._opener.focus) el._opener.focus();
  }
  document.addEventListener("click", function (e) {
    var c = e.target.closest && e.target.closest("[data-close]");
    if (c) closeModal(c.closest(".modal"));
  });
  document.addEventListener("keydown", function (e) {
    if (!stack.length) return;
    var top = stack[stack.length - 1];
    if (e.key === "Escape") { closeModal(top); return; }
    if (e.key === "Tab") {   // keep focus inside the dialog
      var f = top.querySelectorAll("button:not([hidden]):not([disabled])");
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  $("dock").addEventListener("click", function () { openModal($("summaryModal"), $("dock")); });

  // ---------- Schedule picture ----------
  var canvas = document.createElement("canvas");
  var downloadsApi = null;
  var imageMode = "lender";

  function drawSchedule(mode) {
    var d = lastData;
    if (!d) return false;
    var borrower = mode === "borrower";
    var S = 2, pad = 40, rowH = 46, headH = 50;
    var cols = borrower ? [
      { t: "Month", w: 120, a: "left" },
      { t: "Due date", w: 260, a: "left" },
      { t: "Payment", w: 240, a: "right" }
    ] : [
      { t: "Month", w: 90, a: "left" },
      { t: "Due date", w: 170, a: "left" },
      { t: "Payment", w: 150, a: "right" },
      { t: "Interest", w: 140, a: "right" },
      { t: "Principal", w: 150, a: "right" },
      { t: "Balance", w: 150, a: "right" },
      { t: "Status", w: 270, a: "left" }
    ];
    var tableW = cols.reduce(function (s, k) { return s + k.w; }, 0);
    var W = tableW + pad * 2;

    var lines;
    if (borrower) {
      lines = [
        "Loan amount " + money(d.loan) + "   |   Term " + d.months + (d.months === 1 ? " month" : " months"),
        "Interest rate " + d.rate + "% per month   |   Monthly payment " + money(d.firstPay)
      ];
      if (d.fee > 0) lines.push("Admin Fee (one-time) " + money(d.fee) + " is included in month 1");
    } else {
      lines = [
        "Loan " + money(d.loan) + " for " + d.months + (d.months === 1 ? " month" : " months") +
          " at " + d.rate + "% per month (" + d.methodName + ")",
        "Monthly payment " + money(d.firstPay) + "   |   Total interest " + money(d.totalInterest) +
          "   |   Total repayment " + money(d.totalPayment)
      ];
      if (d.fee > 0) lines.push("Admin Fee (one-time) " + money(d.fee) + " is included in the month 1 payment");
      lines.push("Effective rate " + pct(d.eff) + " per month");
    }
    var topH = 56 + 32 * lines.length + 20;
    var H = pad + topH + headH + rowH * d.rows.length + rowH + pad + 24;
    canvas.width = W * S; canvas.height = H * S;
    var c = canvas.getContext("2d");
    c.setTransform(S, 0, 0, S, 0, 0);
    var font = '"IBM Plex Sans", "Segoe UI", Arial, sans-serif';

    c.fillStyle = "#ffffff"; c.fillRect(0, 0, W, H);
    c.textBaseline = "middle";

    c.fillStyle = "#13202b";
    c.font = "700 30px " + font; c.textAlign = "left";
    c.fillText("Payment schedule", pad, pad + 16);
    c.font = "400 18px " + font; c.fillStyle = "#3d4f5c";
    lines.forEach(function (t, i) { c.fillText(t, pad, pad + 56 + 32 * i); });

    var y = pad + topH;

    c.fillStyle = "#13202b"; c.fillRect(pad, y, tableW, headH);
    c.fillStyle = "#ffffff"; c.font = "600 17px " + font;
    var x = pad;
    cols.forEach(function (k) {
      if (k.a === "right") { c.textAlign = "right"; c.fillText(k.t, x + k.w - 14, y + headH / 2); }
      else { c.textAlign = "left"; c.fillText(k.t, x + 14, y + headH / 2); }
      x += k.w;
    });
    y += headH;

    c.font = "400 17px " + font;
    d.rows.forEach(function (r, idx) {
      if (idx % 2 === 1) { c.fillStyle = "#f3f6f8"; c.fillRect(pad, y, tableW, rowH); }
      var due = d.startDate ? dateFmt.format(addMonths(d.startDate, r.n - 1 + d.offset)) : "";
      var cells = borrower
        ? [String(r.n), due, money(r.payment)]
        : [String(r.n), due, money(r.payment), money(r.interest), money(r.principal), money(r.balance), ""];
      c.fillStyle = "#13202b";
      var cx = pad;
      cols.forEach(function (k, i) {
        if (k.a === "right") { c.textAlign = "right"; c.fillText(cells[i], cx + k.w - 14, y + rowH / 2); }
        else { c.textAlign = "left"; c.fillText(cells[i], cx + 14, y + rowH / 2); }
        cx += k.w;
      });
      y += rowH;
    });

    c.fillStyle = "#e3eaee"; c.fillRect(pad, y, tableW, rowH);
    c.fillStyle = "#13202b"; c.font = "700 17px " + font;
    var tcells = borrower
      ? ["Total", "", money(d.totalPayment)]
      : ["Total", "", money(d.totalPayment), money(d.totalInterest), money(d.totalPrincipal), "", ""];
    var tx = pad;
    cols.forEach(function (k, i) {
      if (k.a === "right") { c.textAlign = "right"; c.fillText(tcells[i], tx + k.w - 14, y + rowH / 2); }
      else { c.textAlign = "left"; c.fillText(tcells[i], tx + 14, y + rowH / 2); }
      tx += k.w;
    });
    var bottom = y + rowH;

    c.strokeStyle = "#b9c6cf"; c.lineWidth = 1;
    var top = pad + topH + headH;
    for (var ry = top; ry <= bottom; ry += rowH) {
      c.beginPath(); c.moveTo(pad, ry + 0.5); c.lineTo(pad + tableW, ry + 0.5); c.stroke();
    }
    var gx = pad;
    for (var i = 0; i <= cols.length; i++) {
      c.beginPath(); c.moveTo(gx + 0.5, top - headH); c.lineTo(gx + 0.5, bottom); c.stroke();
      if (i < cols.length) gx += cols[i].w;
    }
    c.strokeStyle = "#13202b"; c.lineWidth = 2;
    c.strokeRect(pad, top - headH, tableW, bottom - (top - headH));

    c.fillStyle = "#6b7c88"; c.font = "400 14px " + font; c.textAlign = "left";
    c.fillText("Generated " + dateFmt.format(new Date()), pad, bottom + 28);
    return true;
  }

  function renderImage() {
    if (!drawSchedule(imageMode)) return false;
    $("scheduleImg").src = canvas.toDataURL("image/png");
    $("scheduleImg").alt = imageMode === "borrower"
      ? "Borrower payment schedule showing month, due date and payment"
      : "Private payment schedule with a blank status column";
    $("image-title").textContent = imageMode === "borrower" ? "Borrower copy" : "Private copy";
    $("imgStatus").textContent = "";
    $("shareImgBtn").hidden = !canShareFiles();
    return true;
  }

  function canShareFiles() {
    try {
      if (!navigator.share || !navigator.canShare || typeof File !== "function") return false;
      return navigator.canShare({ files: [new File([""], "a.png", { type: "image/png" })] });
    } catch (e) { return false; }
  }

  function generate(mode, from) {
    imageMode = mode;
    var go = function () { if (renderImage()) openModal($("imageModal"), from); };
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(go, go);
    else go();
  }
  $("genImgBtn").addEventListener("click", function () { generate("lender", this); });
  $("genBorrowerBtn").addEventListener("click", function () { generate("borrower", this); });

  $("shareImgBtn").addEventListener("click", function () {
    var st = $("imgStatus");
    if (!lastData) return;
    drawSchedule(imageMode);
    canvas.toBlob(function (blob) {
      if (!blob) { st.textContent = "Could not create the image."; return; }
      var name = imageMode === "borrower" ? "payment-schedule-borrower.png" : "payment-schedule.png";
      var file = new File([blob], name, { type: "image/png" });
      navigator.share({ files: [file], title: "Payment schedule" }).then(function () {
        st.textContent = "";
      }, function (err) {
        if (err && err.name === "AbortError") return;
        st.textContent = "Sharing is not available here. Use Save picture instead.";
      });
    }, "image/png");
  });

  $("saveImgBtn").addEventListener("click", function () {
    var st = $("imgStatus");
    if (!lastData) return;
    drawSchedule(imageMode);
    canvas.toBlob(function (blob) {
      if (!blob) { st.textContent = "Could not create the image."; return; }
      var name = imageMode === "borrower" ? "payment-schedule-borrower.png" : "payment-schedule.png";
      if (downloadsApi) {
        downloadsApi.save({ filename: name, data: blob }).then(
          function () { st.textContent = "Picture saved."; },
          function (err) {
            st.textContent = (err && err.code === "declined") ? "Save cancelled." : "Saving is not available here. Press and hold the picture instead.";
          }
        );
      } else {
        try {
          var a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = name;
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
          st.textContent = "Picture saved to your downloads.";
        } catch (e) {
          st.textContent = "Saving is not available here. Press and hold the picture instead.";
        }
      }
    }, "image/png");
  });

  // Enable direct saving when the viewer grants it
  (function () {
    try {
      if (window.claude && typeof window.claude.use === "function") {
        window.claude.use("downloads").then(function (api) { downloadsApi = api || null; }, function () {});
      }
    } catch (e) {}
  })();

  // ---------- Start over (with confirmation) ----------
  $("resetBtn").addEventListener("click", function () { openModal($("confirmModal"), this); });
  $("confirmReset").addEventListener("click", function () {
    var m = $("confirmModal");
    m._opener = null;
    closeModal(m);
    loanChip = DEFAULT_LOAN; $("loanAmount").value = "";
    rateChip = DEFAULT_RATE; $("interestRate").value = "";
    $("months").value = "3"; customTerm = false;
    $("startDate").value = todayISO();
    $("firstPay").value = "1";
    feeChip = false; $("feeAmount").value = ""; syncFeeChip();
    method = "flat";
    document.querySelectorAll("#methodToggle button").forEach(function (x) {
      x.setAttribute("aria-pressed", String(x.dataset.method === "flat"));
    });
    visited = { 1: true };
    [1, 2, 3, 4].forEach(function (n) { setOpen(n, n === 1); });
    visited = { 1: true };
    syncPresets();
    calculate();
    window.scrollTo({ top: 0 });
  });

  syncPresets();
  calculate();
})();

// ---------- Light / dark switch (appearance only) ----------
(function () {
  var btn = document.getElementById("themeBtn");
  var root = document.documentElement;
  if (!btn) return;
  try {
    var saved = localStorage.getItem("loan-theme");
    if (saved === "light" || saved === "dark") root.setAttribute("data-theme", saved);
  } catch (e) {}
  btn.addEventListener("click", function () {
    var now = root.getAttribute("data-theme");
    if (!now) now = (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) ? "dark" : "light";
    var next = now === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next);
    try { localStorage.setItem("loan-theme", next); } catch (e) {}
  });
})();
