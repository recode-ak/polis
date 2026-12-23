import { createPolisModule, PolisJsonRepo } from '@polis/be-polis';
import {
  ExternalPolisModuleDef,
  PolisModuleDef,
} from '@polis/domain/polis/contract';
import { type Identified, UserCaller } from 'dmg-core';
import { ApiApp, CommandEndpoint } from 'dmg-core/app';
import { expectOk, testAppContext, testTrace } from 'dmg-core/testing';
import { type UsersSource, users } from 'open-users/connect';

type Around = (run: () => Promise<Response>) => Promise<Response>;

/** Сервис polis за настоящим HTTP: компании заводят операциями, как команда. */
export class LiveService {
  /** Вмешаться в ответ: задержать. */
  around: Around = (run) => run();
  private readonly api: ApiApp<Identified>;
  private readonly server: ReturnType<typeof Bun.serve>;

  constructor(file: string, people: UsersSource) {
    const { app } = testAppContext();
    this.api = new ApiApp<Identified>(app, [
      users(people),
      {
        def: PolisModuleDef,
        create: (deps) =>
          createPolisModule({ ...deps, polisRepo: new PolisJsonRepo(file) }),
      },
    ]);
    const endpoint = new CommandEndpoint(
      this.api,
      [ExternalPolisModuleDef],
      app.logger,
    );
    this.server = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch: (request) => this.around(() => endpoint.handle(request)),
    });
  }

  get url(): string {
    return `http://127.0.0.1:${this.server.port}`;
  }

  /** Действие человека — внутри сервиса, как командой. */
  async act(uuid: string, uc: string, input: object): Promise<unknown> {
    const caller = new UserCaller<Identified>({ uuid });
    const res = await this.api.dispatchByName(
      PolisModuleDef.name,
      { uc, input },
      caller,
      testTrace(),
    );
    return expectOk(res);
  }

  async down(): Promise<void> {
    await this.server.stop(true);
  }
}
