import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, webkit } from "playwright-core";
import { createServer } from "vite";

let server, browser;
before(async () => {
  server = await createServer({ server: { host: "127.0.0.1", port: 0, strictPort: false, hmr: false } });
  await server.listen();
  browser = process.env.NOCOM_WEBKIT ? await webkit.launch() : await chromium.launch(process.env.CHROME
    ? { executablePath: process.env.CHROME }
    : { channel: "chrome" });
});
after(async () => {
  await browser?.close();
  await server?.close();
});

// A vitrine usa o React real com dados descartáveis. Reter apenas o IPC sob
// teste permite escolher a ordem das respostas sem depender da velocidade do disco.
async function open(t, command) {
  const page = await browser.newPage({ viewport: { width: 360, height: 480 } });
  t.after(() => page.close());
  page.setDefaultTimeout(5000);
  await page.goto(server.resolvedUrls.local[0] + "scripts/vitrine/index.html?lang=pt-BR");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const draft = page.getByRole("textbox", { name: "Nova tarefa" });
  await page.getByRole("checkbox").first().waitFor();
  await page.evaluate((command) => {
    const api = window.__TAURI_INTERNALS__;
    const invoke = api.invoke;
    window.calls = [];
    api.invoke = (cmd, args) => cmd !== command
      ? invoke(cmd, args)
      : new Promise((_, reject) => window.calls.push(() => reject("disco cheio")));
  }, command);
  async function reject() {
    await page.waitForFunction(() => window.calls.length > 0);
    await page.evaluate(() => window.calls.shift()());
  }
  async function submit(title) {
    await draft.fill(title);
    await draft.press("Enter");
  }
  return { page, button, draft, submit, reject };
}

for (const cmd of ["toggle_todo", "clear_completed"]) {
  test(cmd + " rejeitado preserva a inclusão confirmada em paralelo", async (t) => {
    const { page, button, submit, reject } = await open(t, cmd);
    const first = page.getByRole("checkbox", { name: /revisar o PR/ });
    if (cmd === "toggle_todo") await first.click();
    else await button("Limpar concluídas").click();
    await submit("Nova confirmada");
    const added = page.getByRole("checkbox", { name: "Nova confirmada" });
    await added.waitFor();
    await page.waitForFunction(() => [...document.querySelectorAll("[role=checkbox]")].every(
      (box) => box.getAttribute("aria-disabled") !== "true" ||
        !box.closest("li")?.textContent.includes("Nova confirmada")));
    await reject();
    await page.getByRole("alert").first().waitFor();
    assert.equal(await added.count(), 1);
    assert.equal(await first.isChecked(), false);
    assert.equal(await page.getByRole("checkbox", { checked: true }).count(), 1);
  });
}

test("falha em outra aba devolve o texto à origem e preserva o rascunho atual", async (t) => {
  const { page, button, draft, submit, reject } = await open(t, "add_todo");
  await submit("Proposta");
  await button("Casa").click();
  assert.equal(await draft.inputValue(), "");
  await draft.fill("Compras");
  await reject();
  await page.getByRole("alert").first().waitFor();
  assert.equal(await draft.inputValue(), "Compras");
  await button("Trabalho").click();
  assert.equal(await draft.inputValue(), "Proposta");
  await button("Casa").click();
  assert.equal(await draft.inputValue(), "Compras");
});

test("duas inclusões recusadas podem ser recuperadas sem apagar a terceira", async (t) => {
  const { page, draft, submit, reject } = await open(t, "add_todo");
  await submit("Primeira");
  await submit("Segunda");
  await draft.fill("Terceira");
  await reject();
  await reject();
  const cycle = page.getByRole("button", { name: /Alternar rascunho \(2/ });
  await cycle.waitFor();
  assert.equal(await draft.inputValue(), "Terceira");
  for (const text of ["Primeira", "Segunda", "Terceira"]) {
    await cycle.click();
    assert.equal(await draft.inputValue(), text);
  }
});

test("falha ao fechar uma aba de fundo mantém a tarefa criada na aba atual", async (t) => {
  const { page, button, submit, reject } = await open(t, "close_tab");
  await button('Fechar aba "Casa"').click();
  await submit("Criada durante o fechamento");
  await page.getByText("Criada durante o fechamento").waitFor();
  await reject();
  await button("Casa").waitFor();
  assert.equal(await page.getByText("Criada durante o fechamento").count(), 1);
});

test("Backups abre a pasta local e usa a importação sem substituir tarefas", async (t) => {
  const { page, button } = await open(t);
  await page.evaluate(() => {
    const api = window.__TAURI_INTERNALS__;
    const invoke = api.invoke;
    api.invoke = async (cmd, args) => {
      if (cmd === "plugin:dialog|open") {
        window.folder = args.options.defaultPath;
        return "/demo/backups/exemplo.json";
      }
      if (cmd === "import_data") window.imported = args.path;
      return invoke(cmd, args);
    };
  });
  await button("Configurações").click();
  await button("Dados e backups").click();
  await button("Backups…").click();
  await page.waitForFunction(() => !!window.imported);
  assert.deepEqual(await page.evaluate(() => [window.folder, window.imported]),
    ["/demo/backups", "/demo/backups/exemplo.json"]);
  const viewport = page.locator("[data-slot=scroll-area-viewport]");
  assert(await viewport.evaluate((el) => el.scrollWidth <= el.clientWidth));
});

test("aviso de falha do backup mantém a exportação acessível", async (t) => {
  const { page, button } = await open(t);
  await page.evaluate(() => {
    const api = window.__TAURI_INTERNALS__;
    const invoke = api.invoke;
    api.invoke = (cmd, args) => cmd === "backup_info"
      ? Promise.resolve(["/demo/backups", "sem espaço"])
      : invoke(cmd, args);
  });
  await button("Configurações").click();
  await button("Dados e backups").click();
  await page.getByText(/Backup local indisponível/).waitFor();
  assert(await button("Exportar…").isEnabled());
});

test("uma leitura lenta não apaga a inclusão confirmada na aba nova", async (t) => {
  const { page, button, submit } = await open(t);
  await page.evaluate(() => {
    const api = window.__TAURI_INTERNALS__;
    const invoke = api.invoke;
    api.invoke = async (cmd, args) => {
      const value = await invoke(cmd, args);
      if (cmd === "list_todos" && args.tabId === "casa") {
        await new Promise((resolve) => { window.releaseList = resolve; });
      }
      if (cmd === "add_todo") window.saved = true;
      return value;
    };
  });
  await button("Casa").click();
  await page.waitForFunction(() => !!window.releaseList);
  await page.locator(".loading-list").waitFor();
  await submit("Nova em Casa");
  await page.waitForFunction(() => window.saved);
  await page.evaluate(() => window.releaseList());
  await page.locator(".loading-list").waitFor({ state: "detached" });
  await page.getByRole("checkbox").first().waitFor();
  assert.equal(await page.getByRole("checkbox", { name: "Nova em Casa" }).count(), 1);
});

test("arrastar tarefas e abas persiste após recarregar e permite voltar à ordem automática", async (t) => {
  const { page, button } = await open(t);
  const rows = page.locator("[data-todo-id]");
  const tabs = page.locator("[data-tab-id]");
  const first = await rows.first().getAttribute("data-todo-id");
  await rows.first().dragTo(rows.nth(2));
  assert.equal(await rows.nth(2).getAttribute("data-todo-id"), first);
  await tabs.first().dragTo(tabs.nth(1));
  await page.reload();
  await rows.first().waitFor();
  assert.equal(await rows.nth(2).getAttribute("data-todo-id"), first);
  assert.equal(await tabs.first().getAttribute("data-tab-id"), "casa");
  await button("Voltar à ordem automática").click();
  assert.equal(await rows.first().getAttribute("data-todo-id"), first);
});

test("atalhos de ordem movem tarefas e abas sem trocar a aba ativa", async (t) => {
  const { page, button } = await open(t);
  const rows = page.locator("[data-todo-id]");
  const first = await rows.first().getAttribute("data-todo-id");
  await rows.first().getByRole("checkbox").press("Alt+ArrowDown");
  assert.equal(await rows.nth(1).getAttribute("data-todo-id"), first);
  await button("Trabalho").press("Alt+ArrowRight");
  assert.equal(await page.locator("[data-tab-id]").first().getAttribute("data-tab-id"), "casa");
  assert.equal(await button("Trabalho").getAttribute("aria-current"), "true");
});

test("fixação e modo compacto persistem e a remoção do alfinete restaura a ordem", async (t) => {
  const { page, button } = await open(t);
  const rows = page.locator("[data-todo-id]");
  const normal = (await rows.first().boundingBox()).height;
  await page.getByText("revisar o PR do updater", { exact: true }).click({ button: "right" });
  await page.getByText("Fixar no topo").click();
  await button("Configurações").click();
  await button("Aparência").click();
  await page.getByRole("checkbox", { name: "Modo compacto" }).click();
  await button("Concluir").click();
  await page.reload();
  await rows.first().waitFor();
  assert.match(await rows.first().innerText(), /revisar o PR/);
  assert((await rows.first().boundingBox()).height < normal);
  await button("Desafixar").click();
  assert.doesNotMatch(await rows.first().innerText(), /revisar o PR/);
});

test("visão geral abre outra aba e permite reabrir tarefa limpa do histórico", async (t) => {
  const { page, button } = await open(t);
  await button("Limpar concluídas").click();
  await button("Desfazer").waitFor();
  await button("Todas as abas").click();
  await page.getByText("trocar a resistência do chuveiro").click();
  assert.equal(await button("Casa").getAttribute("aria-current"), "true");
  await button("Todas as abas").click();
  await button("Histórico").click();
  await page.getByText("Reabrir").click();
  const restored = page.getByRole("checkbox", { name: /Homebrew/ });
  await restored.waitFor();
  assert.equal(await restored.isChecked(), false);
  assert.equal(await button("Trabalho").getAttribute("aria-current"), "true");
});

test("o tema segue o sistema, respeita a escolha manual e persiste", async (t) => {
  const { page, button } = await open(t);
  const theme = () => page.locator("html").getAttribute("data-theme");
  const color = () => page.locator(".app-frame").evaluate((el) => getComputedStyle(el).backgroundColor);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.waitForSelector('html[data-theme="dark"]');
  const dark = await color();
  await button("Configurações").click();
  await button("Aparência").click();
  await page.getByText("Claro", { exact: true }).click();
  assert.equal(await theme(), "light");
  assert.notEqual(await color(), dark);
  await page.reload();
  await button("Configurações").waitFor();
  assert.equal(await theme(), "light");
  await button("Configurações").click();
  await button("Aparência").click();
  await page.getByText("Escuro", { exact: true }).click();
  await page.emulateMedia({ colorScheme: "light" });
  assert.equal(await color(), dark);
  await page.getByText("Sistema", { exact: true }).click();
  assert.equal(await theme(), "light");
});

test("os três tamanhos preservam o rascunho e não geram rolagem horizontal", async (t) => {
  const { page, button, draft } = await open(t);
  await page.setViewportSize({ width: 540, height: 720 });
  await draft.fill("Revisar tamanho");
  await button("Configurações").click();
  await button("Aparência").click();
  for (const [width, height] of [[420, 560], [500, 680], [360, 480]]) {
    const size = button(`${width} × ${height}`);
    await size.click();
    await page.waitForFunction(() =>
      document.querySelector(".size-choices button[aria-pressed=true]")?.innerText ===
        document.getElementById("root").clientWidth + " × " + document.getElementById("root").clientHeight);
    const box = await page.locator("#root").boundingBox();
    assert.equal(box.width, width);
    assert.equal(box.height, height);
    assert(await page.locator("[data-slot=scroll-area-viewport]").evaluate((el) => el.scrollWidth <= el.clientWidth));
  }
  await button("Concluir").click();
  assert.equal(await draft.inputValue(), "Revisar tamanho");
  await button("Adicionar tarefa (Enter)").click();
  await page.getByRole("checkbox", { name: "Revisar tamanho" }).waitFor();
  assert(await draft.evaluate((el) => el === document.activeElement));
});

test("com movimento reduzido não há animação de deslocamento na lista e no painel", async (t) => {
  const { page, button } = await open(t);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(() => {
    const animate = Element.prototype.animate;
    window.motion = [];
    Element.prototype.animate = function (...args) {
      window.motion.push(args[0]);
      return animate.apply(this, args);
    };
  });
  await page.getByRole("checkbox").first().click();
  await button("Configurações").click();
  await button("Concluir").click();
  assert.deepEqual(await page.evaluate(() => window.motion), []);
});

test("busca vazia, texto longo e mensagem de falha de tamanho", async (t) => {
  const { page, button } = await open(t, "resize_window");
  await button("Buscar").click();
  await page.getByPlaceholder("Buscar…").fill("x".repeat(200));
  await page.getByText(/Tente outro termo/).waitFor();
  assert(await page.locator("[data-slot=scroll-area-viewport]").evaluate((el) => el.scrollWidth <= el.clientWidth));
  await button("Configurações").click();
  await button("Aparência").click();
  await button("420 × 560").click();
  await page.evaluate(() => window.calls.shift()());
  await page.getByText(/Não foi possível redimensionar/).waitFor();
  assert.equal(await button("360 × 480").getAttribute("aria-pressed"), "true");
});

test("concluídas recolhidas e formato circular persistem por recarga", async t => {
  const { page, button } = await open(t);
  await button("Concluídas 1").click();
  await button("Configurações").click();
  await button("Aparência").click();
  await page.getByRole("checkbox", { name: "Caixas de seleção circulares" }).click();
  await page.reload();
  await button("Concluídas 1").waitFor();
  assert.equal(await page.locator('[data-group="done"]').count(), 0);
  assert.equal(await page.getByRole("checkbox").first().evaluate(el => getComputedStyle(el).borderRadius), "50%");
  await button("Concluídas 1").click();
  await page.locator('[data-group="done"]').waitFor();
});

test("menu, retorno por Escape e acesso ao lembrete agendado", async t => {
  const { page, button } = await open(t);
  await page.evaluate(() => window.__TAURI_INTERNALS__.invoke("set_reminder",
    { id: "1", reminder: "on_date", remindAt: Date.now() + 60000 }));
  await button("Configurações").click();
  for (const name of ["Geral", "Aparência", "Atalhos", "Dados e backups", "Sobre"]) {
    await button(name).click();
    await button("Voltar").waitFor();
    await page.keyboard.press("Escape");
    await button(name).waitFor();
  }
  await button("Notificações").click();
  await page.getByRole("button", { name: /Trabalho ·/ }).click();
  await button("Configurações").waitFor();
});

test("arraste entre abas atualiza os contadores e permite desfazer", async t => {
  const { page, button } = await open(t);
  const row = page.locator('[data-todo-id="1"]');
  await row.dragTo(button("Casa"));
  await row.waitFor({ state: "hidden" });
  await button("Casa").getByText("2").waitFor();
  await button("Desfazer").click();
  await row.waitFor();
  await button("Casa").getByText("1").waitFor();
});

test("prévia desloca linhas, rola a lista e cancela com Escape", async t => {
  const { page, submit } = await open(t);
  for (let i = 0; i < 10; i++) await submit("extra " + i);
  const viewport = page.locator('[data-slot="scroll-area-viewport"]').first();
  await viewport.evaluate(el => { el.scrollTop = 0; });
  const rows = page.locator("[data-todo-id]");
  const first = await rows.first().getAttribute("data-todo-id");
  const dataTransfer = await page.evaluateHandle(() => new DataTransfer());
  const area = await viewport.boundingBox();
  await rows.first().dispatchEvent("dragstart", { dataTransfer });
  await rows.nth(2).dispatchEvent("dragover", { dataTransfer, clientX: 100, clientY: Math.floor(area.y + area.height - 10) });
  await page.waitForFunction(() => document.querySelector('[data-slot="scroll-area-viewport"]').scrollTop > 15);
  await page.locator("[data-drop]").waitFor();
  assert.ok(await rows.nth(1).evaluate(el => el.style.translate));
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("[data-drop]").count(), 0);
  assert.equal(await rows.first().getAttribute("data-todo-id"), first);
});

test("ao concluir com o grupo recolhido o foco segue a lista e o progresso chega ao fim", async t => {
  const { page, button, draft } = await open(t);
  await button("Concluídas 1").click();
  await draft.focus();
  await draft.press("ArrowDown");
  await page.keyboard.press("End");
  const active = page.locator('[data-slot="checkbox"]:focus');
  assert.equal(await active.evaluate(el => el.closest("li").nextElementSibling.querySelector("button").ariaExpanded), "false");
  await page.keyboard.press("Home");
  for (let i = 0; i < 6; i++) {
    await active.waitFor();
    await page.keyboard.press("Space");
    await page.locator('.task-progress[title="Progresso da aba — ' + (2 + i) + ' de 7"]').waitFor();
  }
  await page.locator("[data-completed-toggle]:focus").waitFor();
  await page.locator(".empty-state").getByText("Tudo em dia").waitFor();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  assert.equal(await active.getAttribute("aria-checked"), "true");
  await page.keyboard.press("Space");
  await page.locator('.task-progress[data-finished="false"]').waitFor();
});

test("a oferta de desfazer pausa no mouse e no foco, retoma e expira", async t => {
  const { page, button, draft } = await open(t);
  await button("Limpar concluídas").click();
  const undo = button("Desfazer");
  const timer = page.locator(".undo-time");
  await undo.hover();
  await page.waitForFunction(() => document.querySelector(".undo-time")?.style.animationPlayState === "paused");
  await undo.focus();
  await page.mouse.move(5, 5);
  await page.waitForTimeout(6200);
  assert.ok(await undo.isVisible());
  await draft.focus();
  await page.waitForFunction(() => document.querySelector(".undo-time")?.style.animationPlayState === "running");
  await timer.waitFor({ state: "detached", timeout: 7500 });
  await page.locator(".notice-strip").waitFor({ state: "detached" });
  assert.equal(await undo.count(), 0);
});

test("dica de teclado prevalece sobre hover e o movimento reduzido mantém ações", async t => {
  const { page, button } = await open(t);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await button("Buscar").hover();
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".hint-search")).opacity === "1");
  await page.keyboard.press("Tab");
  await button("Configurações").focus();
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".hint-settings")).opacity === "1");
  assert.equal(await page.locator(".hint-search").evaluate(el => getComputedStyle(el).opacity), "0");
  await button("Limpar concluídas").click();
  await button("Desfazer").waitFor();
  assert.equal(await page.locator(".undo-time").isVisible(), false);
  await button("Desfazer").click();
  await button("Concluídas 1").waitFor();
});

test("detalhes do erro permanecem legíveis até dispensar o aviso", async t => {
  const { page, button, draft, reject } = await open(t, "toggle_todo");
  await page.getByRole("checkbox").first().click();
  await reject();
  await button("Detalhes").click();
  await draft.focus();
  await page.mouse.move(1, 1);
  await page.waitForTimeout(6200);
  await page.getByText(/disco cheio/).waitFor();
  const close = page.locator(".notice-strip button").last();
  await close.focus();
  await page.keyboard.press("Enter");
  await page.locator(".notice-strip").waitFor({ state: "detached" });
  assert.ok(await draft.evaluate(el => el === document.activeElement));
});

test("o rodapé conserva o resumo durante a leitura e interpola o arco ao trocar de aba", async t => {
  const { page, button } = await open(t);
  const status = page.locator('footer [role="status"]');
  const before = await status.textContent();
  await page.evaluate(() => {
    const api = window.__TAURI_INTERNALS__;
    const invoke = api.invoke;
    window.ring = document.querySelector(".task-progress circle:nth-child(2)");
    window.ring.addEventListener("transitionrun", e => {
      if (e.propertyName === "stroke-dashoffset") window.arcChanged = true;
    });
    api.invoke = async (cmd, args) => {
      if (cmd === "list_todos" && args.tabId === "casa")
        await new Promise(resolve => { window.finishTab = resolve; });
      return invoke(cmd, args);
    };
  });
  await button("Casa").click();
  await page.locator(".loading-list").waitFor();
  assert.equal(await status.textContent(), before);
  await page.evaluate(() => window.finishTab());
  await page.waitForFunction(() => window.arcChanged);
  assert.ok(await page.evaluate(() => window.ring.isConnected));
  assert.match(await status.textContent(), /1 pendente/);
});

test("anima a saída recolhida e a nova aba com o editor já focado, sem alças", async t => {
  const { page, button } = await open(t);
  assert.equal(await page.locator(".lucide-grip-vertical").count(), 0);
  await page.evaluate(() => {
    document.addEventListener("animationstart", event => {
      if (event.animationName === "complete-fold") window.folded = event.target.inert;
    });
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      if (this.matches("[data-tab-id]") && this.querySelector("input")) window.tabAnimated = true;
      return animate.apply(this, args);
    };
  });
  await button("Concluídas 1").click();
  await page.getByRole("checkbox").first().click();
  await page.waitForFunction(() => window.folded);
  await page.locator("[data-exiting]").waitFor({ state: "detached" });
  await button("Nova aba").click();
  await page.waitForFunction(() => window.tabAnimated);
  const editor = page.getByRole("textbox", { name: "Renomear aba" });
  assert.ok(await editor.evaluate(el => el === document.activeElement && el.selectionEnd === el.value.length));
  await editor.fill("Planejamento");
  await editor.press("Enter");
  await button("Planejamento").waitFor();
});

test("texto e ação de desfazer ficam centralizados ao fechar uma aba", async t => {
  const { page, button } = await open(t);
  await button('Fechar aba "Casa"').click();
  await button("Desfazer").waitFor();
  const delta = await page.locator(".notice-strip").evaluate(el => {
    const mid = node => {
      const rect = node.getBoundingClientRect();
      return rect.top + rect.height / 2;
    };
    return Math.abs(mid(el.querySelector("p")) - mid(el.querySelector("button")));
  });
  assert.ok(delta < 1);
});
