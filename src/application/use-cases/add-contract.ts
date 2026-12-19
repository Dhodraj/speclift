/** Create a contract document, with its boundary decisions left open. */
import { contractId as asContractId, err, ok, refused, type PortError, type Result } from '../../domain/index.ts';
import type { ArtefactCodec, FileStore, Layout, TemplateStore } from '../ports.ts';
import { contractPath } from '../read-view.ts';

export type AddContractDeps = {
  readonly files: FileStore;
  readonly codec: ArtefactCodec;
  readonly templates: TemplateStore;
  readonly layout: Layout;
};

export type AddContractInput = {
  readonly id: string;
  readonly name: string;
  readonly operation: string;
  readonly force: boolean;
};

export const addContract = (
  deps: AddContractDeps,
  input: AddContractInput,
): Result<string, PortError> => {
  const template = deps.templates.read('contract.md');
  if (!template.ok) return template;

  const path = contractPath(deps, input.id);
  const content = deps.codec.fill(template.value, {
    name: input.name === '' ? input.id : input.name,
    operation: input.operation === '' ? input.id : input.operation,
  });

  const written = deps.files.writeNew(path, content, input.force);
  if (!written.ok) return written;
  if (!written.value) {
    return err(refused(`contracts/${input.id}.md already exists.`, 'Use --force to replace.'));
  }
  void asContractId(input.id);
  return ok(path);
};
