# Algoritmo de Berkeley para Sincronização de Relógios com Open MPI

Implementação distribuída do **Algoritmo de Berkeley** para sincronização de relógios físicos em uma quantidade arbitrária $N$ de nós, utilizando **Open MPI** nativo (em C via Node-API) integrado a uma arquitetura modular em **TypeScript**.

- **Instituição:** Universidade Estadual de Santa Cruz (UESC)
- **Disciplina:** Fundamentos de Sistemas Distribuídos
- **Docente:** Prof. Dr. Paulo André S. Giacomin
- **Discente:** Cibelle Sousa Rodrigues

---

## 1. Fundamentação Teórica

Em sistemas distribuídos sem receptor de tempo universal (UTC) compartilhado, o **Algoritmo de Berkeley** busca a **concordância interna** entre todos os relógios da rede por meio de uma média aritmética das defasagens. Conforme apresentado nos slides da disciplina com base em Tanenbaum e Steen (2007), um processo atua como coordenador (**Daemon de Tempo**) e conduz a sincronização em três fases sobre $N$ nós:

```mermaid
sequenceDiagram
    participant N1 as Nó 1 (02:50)
    participant D as Daemon - Nó 0 (03:00)
    participant N2 as Nó 2 (03:25)

    Note over N1,N2: Fase (a) - Consulta de tempo pelo Daemon
    D->>N1: MPI_Send(180 min)
    D->>N2: MPI_Send(180 min)

    Note over N1,N2: Fase (b) - Cálculo e envio das diferenças (T_i - T_daemon)
    N1->>D: MPI_Send(-10 min)
    N2->>D: MPI_Send(+25 min)

    Note over D: Fase (c) - Média dos N relógios (incluindo d_0 = 0)<br/>média = (0 - 10 + 25) / 3 = +5 min
    D->>D: Ajuste local (+5 min) -> 03:05:00
    D->>N1: MPI_Send(+15 min) -> 03:05:00
    D->>N2: MPI_Send(-20 min) -> 03:05:00
```

1. **Fase (a) — Consulta:** O Daemon de Tempo lê seu relógio local $T_{\text{daemon}}$ (em minutos) e o envia para todos os demais $N - 1$ nós via `MPI_Send`.
2. **Fase (b) — Diferenças:** Cada nó $i$ calcula sua diferença relativa $d_i = T_i - T_{\text{daemon}}$ (negativa se atrasado, positiva se adiantado) e responde ao Daemon via `MPI_Send` / `MPI_Recv`. Para o próprio Daemon, $d_{\text{daemon}} = 0$. Como o relógio é circular, $d_i$ é tomada pelo **menor caminho no ciclo de 24 h** (ver a seção 4.2): um nó em `00:10` com o Daemon em `23:50` está `+20 min` adiantado, e não `-1420 min` atrasado.
3. **Fase (c) — Média e Ajustes Relativos:** O Daemon calcula a média aritmética das diferenças de **todos os $N$ nós**:
   $$\bar{d} = \frac{1}{N} \sum_{i=0}^{N-1} d_i$$
   Em seguida, calcula o ajuste individual relativo de cada nó ($\Delta_i = \bar{d} - d_i$), aplica o seu próprio ajuste e envia cada $\Delta_i$ aos respectivos nós via `MPI_Send`, fazendo com que todos os $N$ relógios convirjam para o mesmo horário final ($T_i' = T_i + \Delta_i$).

---

## 2. Arquitetura do Projeto

Para aliar o uso genuíno do runtime **Open MPI** em C com tipagem estática, organização limpa e documentação **JSDoc** em **TypeScript**, o sistema é dividido em camadas desacopladas:

```text
berkley-algorithm-clock-sync/
├── native/
│   └── mpi_addon.c              # Ponte mínima em C (Node-API) para <mpi.h> (MPI_Init, Send, Recv, Barrier, Finalize)
├── src/
│   ├── mpi/
│   │   ├── mpi-communicator.ts  # Interface abstrata do comunicador MPI
│   │   └── openmpi-adapter.ts   # Adaptador concreto que carrega build/mpi_addon.node
│   ├── clock/
│   │   └── local-clock.ts       # Relógio local em minutos e formatação HH:MM:SS
│   ├── berkeley/
│   │   ├── berkeley-math.ts     # Funções matemáticas puras das fases (b) e (c)
│   │   ├── berkeley-types.ts    # Tags de mensagens MPI e contratos de resultado
│   │   ├── time-daemon.ts       # Coordenador (Daemon de Tempo)
│   │   └── clock-node.ts        # Nó participante (escravo)
│   ├── audit/
│   │   └── sync-auditor.ts      # Auditoria pós-sincronização com 3 contraprovas matemáticas via MPI
│   ├── cli/
│   │   ├── parse-options.ts     # Leitura e validação de argumentos de linha de comando
│   │   ├── clock-initializer.ts # Inicialização pela hora real do PC ou lista manual (--clocks)
│   │   └── report-printer.ts    # Impressão ordenada das fases e saída opcional em JSON
│   └── index.ts                 # Ponto de entrada executado pelos N processos via mpirun
└── tests/
    ├── berkeley-unit.test.ts    # Testes unitários da matemática, relógio, protocolo e auditoria
    └── mpi-integration.test.ts  # Testes de integração reais via mpirun para diferentes valores de N
```

---

## 3. Pré-requisitos e Compilação

### Pré-requisitos no Linux
- **Open MPI** (`mpicc` e `mpirun`) instalado no sistema;
- **Compilador C** (`gcc`);
- **Node.js** (v20+) e **npm**. O build localiza automaticamente os headers `node_api.h` a partir do executável `node` em uso (`/usr/include/node` em instalações via gerenciador de pacotes, ou a pasta `include/node` da versão ativa no `nvm`).

### Instalação e Build
```bash
# 1. Instalar as dependências de desenvolvimento do TypeScript
npm install

# 2. Compilar o módulo nativo C (via mpicc) e o código TypeScript (via tsc)
npm run build
```

---

## 4. Como Executar

O programa aceita **qualquer quantidade $N \ge 1$ de processos** no `mpirun -np <N>`. Quando $N$ for maior que o número de núcleos lógicos do processador da máquina, inclua a flag `--oversubscribe` do Open MPI.

### 4.1. Modo Automático (Hora Real do Computador)
Por padrão, o Daemon (`Nó 0`) inicia exatamente com a **hora real atual do computador**, enquanto os demais $N - 1$ nós recebem desvios aleatórios em minutos inteiros (padrão: entre `-30 min` e `+30 min`):

```bash
# Execução rápida padrão com 4 nós
npm start

# Execução com uma quantidade arbitrária de nós (ex.: 8 ou 25 nós)
mpirun --oversubscribe -np 8 node dist/src/index.js
mpirun --oversubscribe -np 25 node dist/src/index.js --max-drift 45

# Repetindo exatamente o mesmo sorteio aleatório com semente fixa
mpirun --oversubscribe -np 6 node dist/src/index.js --seed 42
```

### 4.2. Modo Manual (`--clocks`) — Reproduzindo os Slides da Aula
Para informar manualmente os horários iniciais (`HH:MM` ou `HH:MM:SS`) de cada um dos $N$ nós:

```bash
# Exemplo clássico do Slide 8 (03:00, 02:50 e 03:25 -> todos convergem para 03:05:00)
mpirun -np 3 node dist/src/index.js --clocks 03:00,02:50,03:25

# Exercício do Slide 12 (Daemon 18:00, -48 min, +68 min, -88 min -> todos convergem para 17:43:00)
mpirun -np 4 node dist/src/index.js --clocks 18:00,17:12,19:08,16:32

# Virada da meia-noite (23:50, 00:10 e 00:00 -> todos convergem para 00:00:00)
mpirun -np 3 node dist/src/index.js --clocks 23:50,00:10,00:00
```

#### Virada da meia-noite e premissa de defasagem de até 12 h
Os horários de `--clocks` ficam no intervalo `[00:00, 24:00)`, então um nó pode estar "do outro lado" da meia-noite em relação ao Daemon. A Fase `(b)` interpreta cada diferença pelo **menor caminho no ciclo de 24 h**, assumindo que **nenhum relógio está a mais de 12 h (720 min) do Daemon** — premissa natural do Algoritmo de Berkeley, que trata de defasagens pequenas. Diferenças fora de `[-720, +720]` são trazidas para esse intervalo somando ou subtraindo múltiplos de 1440 min.

- **Caso ambíguo:** uma diferença de **exatamente 12 h** (ex.: `--clocks 00:00,12:00`) pode ser lida como `+720` ou `-720 min`. O valor é mantido como foi calculado (`12:00 - 00:00 = +720`), sem normalização. Assim, o modo automático com `--max-drift 720` continua idêntico: um desvio sorteado de `-720` nunca é virado para `+720`.
- **Modo automático:** como os desvios sorteados já estão em `[-720, +720]`, a normalização nunca muda o resultado nesse modo.

### 4.3. Opções da CLI
| Opção | Descrição |
| :--- | :--- |
| `--clocks <h0,h1,...>` | Define manualmente os $N$ horários iniciais separados por vírgula (`HH:MM` ou `HH:MM:SS`). |
| `--max-drift <minutos>` | Amplitude máxima do desvio inteiro aleatório nos $N - 1$ nós no modo automático (padrão: `30`). |
| `--seed <inteiro>` | Semente opcional para tornar o sorteio de desvios reprodutível. |
| `--json` | Emite o relatório completo das fases e da auditoria em formato JSON estruturado. |
| `-h`, `--help` | Exibe o guia rápido de opções no terminal. |

---

## 5. Auditoria Matemática e Testes Automatizados

Ao final de toda execução (após o encerramento da Fase `(c)`), o módulo independente `sync-auditor.ts` recolhe via MPI os relógios finais reais da memória de todos os $N$ processos e valida três contraprovas:

1. **Unanimidade entre processos:** confirma que o desvio máximo entre quaisquer dois relógios finais no sistema é zero;
2. **Contraprova por caminho independente:** calcula diretamente a média dos horários iniciais absolutos coletados via MPI e verifica se coincide com o horário alcançado pelos ajustes relativos de Berkeley;
3. **Soma residual nula:** confirma que a soma das diferenças dos relógios finais em relação ao Daemon é igual a `0 min`.

Todas as comparações são **circulares** (menor caminho no ciclo de 24 h, ancorado no Daemon). Assim, relógios finais em `1440` e `0` minutos — ambos exibidos como `00:00:00` — são considerados iguais. Na Prova 2, cada horário inicial é primeiro trazido para a mesma "volta" do Daemon ($T_{\text{daemon}} + \frac{1}{N}\sum \text{wrap}(T_i - T_{\text{daemon}})$), para que `23:50` e `00:10` resultem em `00:00` e não na média ingênua `12:00`. A contraprova **continua independente** do protocolo: ela parte dos horários iniciais absolutos lidos da memória de cada processo, e não das diferenças reportadas na Fase `(b)`. Sem virada da meia-noite, o valor coincide exatamente com $\frac{1}{N}\sum T_i^{\text{inicial}}$.

Para executar a suíte automatizada completa (testes unitários + integração real via `mpirun` em múltiplas escalas de nós):

```bash
# Compila e executa todos os testes unitários e de integração MPI
npm test

# Executa especificamente a bateria de auditoria real no Open MPI
npm run audit
```

---

## 6. Discussão Qualitativa e Possíveis Extensões Teóricas

Esta implementação segue estritamente o modelo apresentado nos slides da disciplina (média aritmética direta de todos os $N$ nós utilizando comunicação ponto-a-ponto `MPI_Send` / `MPI_Recv`). Em cenários industriais ou de larga escala, três aspectos costumam ser discutidos na literatura como extensões naturais:

1. **Tolerância a relógios discrepantes (*outliers*):**
   Na formulação detalhada por Tanenbaum e Steen (2007), o Daemon pode opcionalmente definir um limiar máximo aceitável de defasagem ($\delta$) ao calcular a média $\bar{d}$, descartando da conta relógios defeituosos ou excessivamente distantes para que um único nó desregulado não distorça o horário coletivo da rede (embora esse nó ainda receba seu ajuste individual para voltar à sincronia). Adotou-se aqui a média integral de todos os $N$ relógios em fidelidade direta ao modelo e aos exercícios trabalhados em aula.

2. **Estimativa do atraso de propagação na rede (RTT):**
   No modelo didático do Slide 8, o tempo de trânsito das mensagens na rede local é tratado como desprezível diante da granularidade de minutos. Em redes com latência relevante, a Fase `(a)` e a Fase `(b)` permitem ao Daemon medir o *Round-Trip Time* ($\text{RTT}_i$) até cada nó e descontar aproximadamente $\text{RTT}_i / 2$ da diferença recebida, de forma análoga ao algoritmo de Cristian. Vale notar que a decisão do Algoritmo de Berkeley de transmitir **ajustes relativos** ($\Delta_i = +15$, $-20$) na Fase `(c)` — em vez de transmitir o novo horário absoluto (`03:05`) — já protege naturalmente a etapa final contra atrasos de envio na rede.

3. **Escalabilidade da comunicação (`MPI_Send`/`MPI_Recv` vs. Primitivas Coletivas):**
   Com primitivas ponto-a-ponto (`MPI_Send` e `MPI_Recv`), o Daemon realiza $N - 1$ interações sequenciais em cada fase, resultando em complexidade $O(N)$ no coordenador, o que espelha fielmente as setas individuais do protocolo estudado e tem custo na casa de microssegundos para dezenas de processos locais. Em supercomputadores com milhares de servidores interconectados (por exemplo, $N = 1.024$), as fases `(a)`, `(b)` e `(c)` podem ser mapeadas respectivamente para as primitivas coletivas `MPI_Bcast`, `MPI_Gather` e `MPI_Scatter`, que utilizam árvores binomiais internas do Open MPI para reduzir a profundidade de comunicação de $N - 1$ etapas ($1.023$) para $\log_2(N)$ etapas ($10$), atingindo complexidade $O(\log N)$.

---

## 7. Referências Bibliográficas

- GIACOMIN, Paulo André S. **Sincronização de Relógios** (Notas de aula — Fundamentos de Sistemas Distribuídos). Ilhéus: UESC, 2026.
- TANENBAUM, Andrew S.; STEEN, Maarten van. **Sistemas Distribuídos: princípios e paradigmas**. 2ª ed. São Paulo: Pearson Prentice Hall, 2007.
- KENDALL, Wes. **MPI Send and Receive**. MPI Tutorial. Disponível em: https://mpitutorial.com/tutorials/mpi-send-and-receive/.
- THE OPEN MPI TEAM. **Open MPI Documentation**. Disponível em: https://www.open-mpi.org/doc/.
