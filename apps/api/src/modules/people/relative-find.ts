import { Injectable } from '@nestjs/common';
import { SEARCH_LIMIT, searchWords, type RelativeMatches } from '@sodiq/shared';
import { sql } from 'kysely';
import { transactionMoment, Transactions } from '../../database/transactions.js';

/** Spaces, brackets and hyphens a person types between the digits of a phone. */
const PHONE_TYPED = /^\+?[0-9\s()-]+$/;

/**
 * The one search for relatives (task 11.32; `04`, Close relatives, Adding a
 * relative: "One search field finds an existing relative of the whole school,
 * by any words of the name (in Latin or Cyrillic letters) or by the phone from
 * 4 digits. Each result shows the name, the full phone, and each linked
 * child's first name, class and branch"; `edge/close-relatives`, the branch
 * row: the exception to "staff can open a relative's page only if a student of
 * their own branch is linked"). For the roles that add relatives: the route
 * requires `relatives` `create`. Relatives of other branches are read only
 * through `relatives_found` and `relative_children` of 0196, which answer the
 * relative and, of each child, the first name, the class and the branch name
 * (decision 2, Look first, approved by the owner).
 */
@Injectable()
export class RelativeFinder {
  constructor(private readonly transactions: Transactions) {}

  find(access: { branchIds: readonly string[] }, typed: string): Promise<RelativeMatches> {
    const words = searchWords(typed) ?? [];
    const digits = PHONE_TYPED.test(typed) ? typed.replace(/[^0-9]/g, '') : '';
    return this.transactions.run(access.branchIds, async (transaction) => {
      const found = await sql<{
        id: string;
        full_name: string;
        phone: string | null;
        archived: boolean;
      }>`
        select id, full_name, phone, archived
        from relatives_found(${words}::text[], ${digits}, ${SEARCH_LIMIT + 1})
      `.execute(transaction);
      const rows = found.rows.slice(0, SEARCH_LIMIT);
      const ids = rows.map((row) => row.id);
      const moment = await transactionMoment(transaction);
      const children =
        ids.length === 0
          ? []
          : (
              await sql<{
                relative_id: string;
                first_name: string;
                grade: number | null;
                class_name: string | null;
                branch_name: string;
                responsible: boolean;
              }>`
                select relative_id, first_name, grade, class_name, branch_name, responsible
                from relative_children(${ids}::uuid[], ${moment})
              `.execute(transaction)
            ).rows;
      return {
        items: rows.map((row) => ({
          id: row.id,
          fullName: row.full_name,
          phone: row.phone,
          archived: row.archived,
          children: children
            .filter((child) => child.relative_id === row.id)
            .map((child) => ({
              firstName: child.first_name,
              class:
                child.grade === null || child.class_name === null
                  ? null
                  : { grade: Number(child.grade), name: child.class_name },
              branchName: child.branch_name,
              responsible: child.responsible,
            })),
        })),
        more: found.rows.length > SEARCH_LIMIT,
      };
    });
  }
}
