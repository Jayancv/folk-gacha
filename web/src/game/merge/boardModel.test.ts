import { describe, expect, it } from 'vitest';
import { makeCard, TEMPLATES } from '../../dev/fakePack';
import { MAX_LEVEL } from '../cards/model';
import { DESIGN_HEIGHT, DESIGN_WIDTH } from '../layout';
import {
    BOARD_SIZE,
    boardHint,
    boardOrder,
    edgeScrollSpeed,
    maxScroll,
    ROW_H,
    slotCountFor,
    slotPosition,
    CELL_H,
    CELL_W,
    FAILURE_TEXT,
    focusLayout,
    GAP,
    isLevelUpMatch,
    levelUpArt,
    LOCK_BADGE,
    LOCK_FAILURE,
    lockOf,
    mergeLabel,
    SLOTS,
    slotAt
} from './boardModel';

const t = (id: string) => TEMPLATES.find(t => t.templateId === id)!;

describe('board geometry', () =>
{
    it('has one slot per board position, row by row', () =>
    {
        expect(SLOTS).toHaveLength(BOARD_SIZE);
        expect(SLOTS[1].x).toBeGreaterThan(SLOTS[0].x);
        expect(SLOTS[4].y).toBeGreaterThan(SLOTS[0].y);
        expect(SLOTS[4].x).toBeCloseTo(SLOTS[0].x);
    });

    it('fits inside the design safe area and is horizontally centred', () =>
    {
        for (const s of SLOTS)
        {
            expect(s.x - CELL_W / 2).toBeGreaterThanOrEqual(0);
            expect(s.x + CELL_W / 2).toBeLessThanOrEqual(DESIGN_WIDTH);
            expect(s.y - CELL_H / 2).toBeGreaterThanOrEqual(0);
            expect(s.y + CELL_H / 2).toBeLessThanOrEqual(DESIGN_HEIGHT);
        }
        const left = SLOTS[0].x - CELL_W / 2;
        const right = DESIGN_WIDTH - (SLOTS[3].x + CELL_W / 2);
        expect(left).toBeCloseTo(right);
    });

    it('leaves room at the bottom for the React tab bar', () =>
    {
        const bottom = Math.max(...SLOTS.map(s => s.y + CELL_H / 2));
        expect(bottom).toBeLessThanOrEqual(1160);
    });

    it('cells do not overlap', () =>
    {
        expect(SLOTS[1].x - SLOTS[0].x).toBeCloseTo(CELL_W + GAP);
        expect(SLOTS[4].y - SLOTS[0].y).toBeCloseTo(CELL_H + GAP);
    });
});

describe('slotAt', () =>
{
    it('finds the slot under each slot centre', () =>
    {
        SLOTS.forEach((s, i) => expect(slotAt(s.x, s.y)).toBe(i));
    });

    it('counts half the gap towards each neighbouring cell', () =>
    {
        const s = SLOTS[5];
        expect(slotAt(s.x + CELL_W / 2 + GAP / 2 - 0.5, s.y)).toBe(5);
        expect(slotAt(s.x + CELL_W / 2 + GAP / 2 + 0.5, s.y)).toBe(6);
    });

    it('returns -1 outside the board', () =>
    {
        expect(slotAt(DESIGN_WIDTH / 2, 50)).toBe(-1);
        expect(slotAt(-100, SLOTS[0].y)).toBe(-1);
        expect(slotAt(DESIGN_WIDTH / 2, DESIGN_HEIGHT)).toBe(-1);
    });
});

describe('scrolling board', () =>
{
    it('continues the grid below the first screen', () =>
    {
        expect(slotPosition(5)).toEqual(SLOTS[5]);
        expect(slotPosition(20).y - slotPosition(16).y).toBeCloseTo(ROW_H);
        expect(slotPosition(20).x).toBeCloseTo(SLOTS[0].x);
    });

    it('finds the slot under a point at any scroll', () =>
    {
        const s = slotPosition(21);
        expect(slotAt(s.x, s.y - 3 * ROW_H, 3 * ROW_H, 40)).toBe(21);
        expect(slotAt(s.x, s.y, 0, 40)).toBe(21);
        expect(slotAt(s.x, s.y, 0, 20)).toBe(-1); // past the last slot
        expect(slotAt(SLOTS[0].x, SLOTS[0].y - ROW_H, 0, 40)).toBe(-1); // above the grid
    });

    it('fills whole rows and scrolls only when the board is taller than the view', () =>
    {
        expect(slotCountFor(3)).toBe(BOARD_SIZE);
        expect(slotCountFor(17)).toBe(20);
        expect(slotCountFor(40)).toBe(40);
        expect(maxScroll(BOARD_SIZE, 1200)).toBe(0);
        expect(maxScroll(40, 1100)).toBeCloseTo((210 + 10 * ROW_H - GAP) - 1100);
    });

    it('scrolls faster the closer a dragged card is to an edge', () =>
    {
        expect(edgeScrollSpeed(600, 200, 1100)).toBe(0);
        expect(edgeScrollSpeed(200, 200, 1100)).toBe(-18);
        expect(edgeScrollSpeed(1100, 200, 1100)).toBe(18);
        expect(edgeScrollSpeed(1045, 200, 1100)).toBeCloseTo(9);
    });
});

describe('boardOrder', () =>
{
    const card = (id: string, spirit: string, level = 1, over = {}) => ({ ...makeCard(t(spirit), level), id, ...over });

    it('puts pairs first, side by side, then the rest newest first', () =>
    {
        const cards = [card('a', 'malu'), card('b', 'gaja-calf'), card('c', 'monara'), card('d', 'gaja-calf'), card('e', 'malu'), card('f', 'malu', 2)];
        expect(boardOrder(cards).map(c => c.id)).toEqual(['a', 'e', 'b', 'd', 'c', 'f']);
    });

    it('never pairs locked or max-level cards, and puts locked cards last', () =>
    {
        const cards = [card('a', 'malu'), card('b', 'monara'), card('c', 'malu', 1, { inTrade: true }), card('d', 'gaja-calf', 5), card('e', 'gaja-calf', 5)];
        expect(boardOrder(cards).map(c => c.id)).toEqual(['a', 'b', 'd', 'e', 'c']);
    });

    it('keeps locked cards newest first at the end', () =>
    {
        const cards = [card('a', 'malu', 1, { inTournament: true }), card('b', 'monara'), card('c', 'gaja-calf', 1, { inTrade: true }), card('d', 'malu', 2)];
        expect(boardOrder(cards).map(c => c.id)).toEqual(['b', 'd', 'a', 'c']);
    });

    it('names the lock', () =>
    {
        expect(lockOf(card('a', 'malu'))).toBeNull();
        expect(lockOf(card('a', 'malu', 1, { inTrade: true }))).toBe('trade');
        expect(lockOf(card('a', 'malu', 1, { inTrade: true, inTournament: true }))).toBe('tournament');
        expect(FAILURE_TEXT[LOCK_FAILURE.trade]).toBe('Offered in a trade');
        expect(LOCK_BADGE.tournament).toContain('In tournament');
    });
});

describe('focusLayout', () =>
{
    const malu = (n: number) => ({ ...makeCard(t('malu')), id: `m${n}` });
    const newest = Array.from({ length: BOARD_SIZE }, (_, i) => ({ ...makeCard(t('gaja-calf')), id: `n${i}` }));

    it('puts the focused card first, then its matches, then the newest cards', () =>
    {
        const board = focusLayout('m2', [malu(1), malu(2), malu(3)], newest, BOARD_SIZE);
        expect(board.map(c => c.id).slice(0, 5)).toEqual(['m2', 'm1', 'm3', 'n0', 'n1']);
        expect(board).toHaveLength(BOARD_SIZE);
    });

    it('lists each card once', () =>
    {
        const board = focusLayout('m1', [malu(1)], [malu(1), ...newest]);
        expect(board.filter(c => c.id === 'm1')).toHaveLength(1);
    });

    it('still fills the board when the focused card is gone (merged away)', () =>
    {
        expect(focusLayout('gone', [malu(1)], newest, 4).map(c => c.id)).toEqual(['m1', 'n0', 'n1', 'n2']);
    });
});

describe('levelUpArt', () =>
{
    it('is the next level of cards that have a level-up partner', () =>
    {
        const cards = [makeCard(t('malu'), 1), makeCard(t('ura'), 1), makeCard(t('malu'), 1), makeCard(t('malu'), 2)];
        expect(levelUpArt(cards)).toEqual([{ templateId: 'malu', level: 2 }, { templateId: 'malu', level: 2 }]);
        expect(levelUpArt([makeCard(t('malu'), MAX_LEVEL), makeCard(t('malu'), MAX_LEVEL)])).toEqual([]);
    });
});

describe('isLevelUpMatch', () =>
{
    it('matches the same card at the same level', () =>
    {
        expect(isLevelUpMatch(makeCard(t('malu')), makeCard(t('malu')))).toBe(true);
    });

    it('rejects different levels, different cards and max level', () =>
    {
        expect(isLevelUpMatch(makeCard(t('malu'), 1), makeCard(t('malu'), 2))).toBe(false);
        expect(isLevelUpMatch(makeCard(t('malu')), makeCard(t('ura')))).toBe(false);
        expect(isLevelUpMatch(makeCard(t('malu'), MAX_LEVEL), makeCard(t('malu'), MAX_LEVEL))).toBe(false);
    });

    it('does not match a card with itself', () =>
    {
        const card = makeCard(t('malu'));
        expect(isLevelUpMatch(card, card)).toBe(false);
    });

    it('never hints recipes (recipe partners are not matches)', () =>
    {
        expect(isLevelUpMatch(makeCard(t('gaja-calf')), makeCard(t('simha')))).toBe(false);
    });
});

describe('board text', () =>
{
    it('shows a plain count when everything fits', () =>
    {
        expect(boardHint(11, 11)).toBe('Drag a card onto another to merge\n11 cards');
    });

    it('names the card the board was opened on', () =>
    {
        expect(boardHint(5, 5, { name: 'Monara Chick', matches: 2 })).toBe('Drag one Monara Chick onto another to level up\n5 cards');
        expect(boardHint(5, 5, { name: 'Ura Boarlet', matches: 0 })).toBe('No Ura Boarlet to level up with yet\nTry it on a different spirit: some combine');
    });

    it('says how many are hidden when the collection is bigger than the board', () =>
    {
        expect(boardHint(16, 21)).toBe('Drag a card onto another to merge\nShowing 16 of 21 cards');
    });

    it('has a message for every failure', () =>
    {
        for (const key of ['no_recipe', 'max_level', 'not_owned', 'network'] as const)
        {
            expect(FAILURE_TEXT[key]).toBeTruthy();
        }
    });

    it('labels level-ups, new recipes and known recipes', () =>
    {
        const lvl2 = makeCard(t('gaja-calf'), 2);
        const gajasinghe = makeCard(t('gajasinghe'));
        expect(mergeLabel({ requestId: 'r', ok: true, kind: 'level_up', card: lvl2, discovered: false })).toBe('Level 2!');
        expect(mergeLabel({ requestId: 'r', ok: true, kind: 'recipe', card: gajasinghe, discovered: true })).toBe('New recipe!\nGajasinghe');
        expect(mergeLabel({ requestId: 'r', ok: true, kind: 'recipe', card: gajasinghe, discovered: false })).toBe('Gajasinghe');
    });
});
