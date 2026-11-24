import {
  CHAT_PLAN_START,
  CHAT_PLAN_END,
  parseChatPlan,
  type ChatPlanProposal,
} from '@sui/contracts';

export const proposalInstructions = (today: unknown): string =>
  `Capacidad goal_proposal_v1. Acompañá sin imponer productividad. Solamente si la persona quiere convertir una idea o meta en pasos, proponé un plan. Si falta un objetivo comprensible, preguntá solamente por él. Ante crisis priorizá seguridad, sin propuesta. No hace falta cerrar con pregunta cuando ya hay propuesta útil. Texto conversacional breve, sin repetir detalles del plan. Al final emití exactamente ${CHAT_PLAN_START} seguido de JSON y ${CHAT_PLAN_END}, sin markdown ni texto posterior. JSON: {"title":"objetivo","milestones":[{"id":"paso-1","title":"acción pequeña","estimatedMinutes":10}]}. Incluí entre 3 y 5 hitos distintos, cada uno de 1 a 20 minutos enteros, títulos de hasta 240 caracteres. Fecha opcional "deadline":"YYYY-MM-DD" únicamente si la persona expresó fecha; si no, omitila. Nunca elijás meta de destino ni afirmés haber guardado o cambiado datos. Fecha local de referencia: ${typeof today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(today) ? today : 'sin indicar'}.`;

export class ProposalBuffer {
  private pending = '';
  private block: string | null = null;
  private invalid = false;

  push(delta: string): string {
    if (this.block !== null) {
      if (this.block.length + delta.length > 12000) this.invalid = true;
      if (!this.invalid) this.block += delta;
      return '';
    }
    this.pending += delta;
    const start = this.pending.indexOf(CHAT_PLAN_START);
    if (start >= 0) {
      const text = this.pending.slice(0, start);
      this.block = this.pending.slice(start + CHAT_PLAN_START.length);
      this.pending = '';
      return text;
    }
    let held = 0;
    for (let length = 1; length < CHAT_PLAN_START.length; length++) {
      if (this.pending.endsWith(CHAT_PLAN_START.slice(0, length))) held = length;
    }
    const text = this.pending.slice(0, this.pending.length - held);
    this.pending = this.pending.slice(this.pending.length - held);
    return text;
  }

  finish(): { text: string; proposal: ChatPlanProposal | null; invalid: boolean } {
    if (this.block === null) return { text: '', proposal: null, invalid: this.pending.length > 0 };
    const end = this.block.indexOf(CHAT_PLAN_END);
    if (this.invalid || end < 0 || this.block.slice(end + CHAT_PLAN_END.length).trim()) {
      return { text: '', proposal: null, invalid: true };
    }
    try {
      const proposal = parseChatPlan(JSON.parse(this.block.slice(0, end)));
      if (proposal?.milestones.some((step) => step.estimatedMinutes > 20))
        return { text: '', proposal: null, invalid: true };
      return { text: '', proposal, invalid: !proposal };
    } catch {
      return { text: '', proposal: null, invalid: true };
    }
  }
}
