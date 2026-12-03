/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Generations on the canvas, from the request to the file in the library.
 *
 * - A prompt (`generate`) gets one empty geometry per output, placed beside
 *   the work (see ./placement) and brought into view. Each stands in for its
 *   output — the pulse, headed by the job's progress (see ./placeholder) — until
 *   the result lands as the geometry's paint.
 * - A transform (`transform`) is run over the media a node shows on top (see
 *   ./media); the node pulses meanwhile, and the result is laid over the paint
 *   it was made from, which is hidden rather than removed.
 *
 * What a model returns is copied into the project library, which only ever
 * holds files that exist: nothing is reserved there for a job in flight, and
 * a job that fails leaves no trace but the toast saying why. A paid job the
 * app quit on is brought into the library when the project is next open
 * (`recover`).
 */

import { Audio, ImagePaint, Rect, VideoPaint, authoredElement, renderAuthored } from '@diffusionstudio/reconciler';
import { AssetId, Cache, getCameraMatrix, getLibrary, getNextName, getParentEntity, Library, Paint, revealRect, Root, Selected, Size, Source } from '@diffusionstudio/runtime';
import { assetName } from '@diffusionstudio/assets';
import { toast } from 'somoto';

import { editorSession } from '@/dapi/session';
import { claimJob, fileRef, followJob, isTerminal, jobFailure, runJob, storeFile, unclaimedJobs } from '@/lib/jobs';

import { getDocumentEditor } from '../editor';
import { findPlacement, PLACEMENT_GAP } from './placement';
import { trackPlaceholder } from './placeholder';
import { topMedia } from './media';

import type { Asset } from '@diffusionstudio/assets';
import type { StudioJob, StudioRequest } from '@diffusionstudio/dapi';
import type { Entity, World } from 'koota';
import type { NodeMedia } from './media';
import type { GenerationState, Placeholder } from './placeholder';

/** What a prompt asks for, as far as the canvas is concerned. */
export interface GenerationOutput {
	/** What each output lands as: a paint of its placeholder, or an `<audio>` in its place. */
	kind: 'image' | 'video' | 'audio';
	/** How many outputs the request makes, each with a placeholder of its own. */
	count: number;
	/** The box of each placeholder; a picture's is corrected to the result's proportions. */
	size: { width: number; height: number };
	/** What a failure is reported under, e.g. "Image generation failed". */
	title: string;
}

/**
 * The progress of one job, as its placeholders show it: "Queued" until the
 * job runs, then "Generating" with the share of its estimate that has passed
 * — counted on to the end, so a job that lands in time goes from a progress
 * straight to its name. Once the estimate is spent there is no progress left
 * to show: it reads "Taking a bit longer" while the model works, and "Almost
 * done" once the model is done and the result is on its way into the project.
 */
class Progress {
	private job: StudioJob | undefined;
	/** When the job was first seen running, on this clock. */
	private since = 0;

	public readonly update = (job: StudioJob): void => {
		following.add(job.id);
		if (job.status !== 'queued' && !this.since) this.since = Date.now();
		this.job = job;
	};

	public readonly state = (): GenerationState => {
		const job = this.job;
		if (!job || job.status === 'queued') return { label: 'Queued' };
		const progress = job.progress ?? (Date.now() - this.since) / (job.etaSeconds * 1000);
		if (progress < 1) return { label: 'Generating', progress };
		return { label: job.status === 'succeeded' || job.phase === 'finalizing' ? 'Almost done' : 'Taking a bit longer' };
	};
}

/**
 * Generates what `request` asks for into empty geometries on the canvas (see
 * the module comment). A paid request does not start over `maxUsd`.
 */
export async function generate(
	world: World,
	output: GenerationOutput,
	request: StudioRequest,
	maxUsd: number | undefined,
): Promise<void> {
	const library = world.get(Library);
	const root = world.get(Root);
	if (!library || !root?.get(Source)?.value) {
		toast('Nothing to generate into', { description: 'Open a project first.' });
		return;
	}

	const editor = getDocumentEditor(world);
	const { width, height } = output.size;
	const block = findPlacement(world, output.count * width + (output.count - 1) * PLACEMENT_GAP, height);

	revealRect(world, block);
	editor.reportEdit(root, 'camera', getCameraMatrix(world));

	const progress = new Progress();
	const placeholders: Placeholder[] = [];
	const inserted: Entity[] = [];

	// A picture or a clip keeps its proportions; a sound's box is only where it sits.
	const proportions = output.kind === 'audio' ? {} : { keepAspectRatio: true };

	for (let index = 0; index < output.count; index++) {
		const x = Math.round(block.x + index * (width + PLACEMENT_GAP));
		const y = Math.round(block.y);
		const [entity] = editor.insertElement(root, () => (
			<Rect {...proportions} x={x} y={y} width={width} height={height} />
		));
		const placeholder = entity && trackPlaceholder(world, entity, progress.state);
		if (!placeholder) continue;
		inserted.push(entity);
		placeholders.push(placeholder);
	}
	if (inserted.length) editor.select(inserted);

	try {
		const job = await runJob(request, { maxUsd, projectDir: projectDir() }, progress.update);
		if (job.status !== 'succeeded') throw new Error(jobFailure(job));

		const results = await Promise.all(job.assets.map((file) => storeFile(library, job, file)));
		void claimJob(job.id);
		let orphaned = 0;
		placeholders.forEach((placeholder, index) => {
			const entity = placeholder.entity();
			const result = results[index];
			if (!entity) orphaned += result ? 1 : 0;
			else if (result) land(world, entity, result);
			else editor.remove(entity);
		});
		if (orphaned) {
			toast('Generation finished', { description: 'Its placeholder was removed, so the result is in the library only.' });
		}
	} catch (error) {
		editor.remove(placeholders.map((placeholder) => placeholder.entity()).filter((entity) => entity !== undefined));
		report(output.title, error);
	} finally {
		for (const placeholder of placeholders) placeholder.release();
	}
}

/**
 * Runs `request` over the media `media` shows (see the module comment);
 * `request` is handed the input.
 */
export async function transform(
	world: World,
	media: NodeMedia,
	title: string,
	request: (input: { path: string }) => StudioRequest,
	maxUsd: number | undefined,
): Promise<void> {
	const library = world.get(Library);
	const input = library?.get(media.paint.get(AssetId)?.value ?? '');
	if (!library || !input) {
		toast(title, { description: 'The media has not loaded yet.' });
		return;
	}

	const progress = new Progress();
	const placeholder = trackPlaceholder(world, media.node, progress.state);
	const paint = media.paint === media.node ? undefined : media.paint.get(Source)?.value;

	try {
		const job = await runJob(request(fileRef(library, input)), { maxUsd, projectDir: projectDir() }, progress.update);
		if (job.status !== 'succeeded') throw new Error(jobFailure(job));

		const [file] = job.assets;
		if (!file) throw new Error('The model returned nothing.');
		const result = await storeFile(library, job, file);
		void claimJob(job.id);

		const node = placeholder?.entity();
		if (node) overlay(world, node, paint, result);
		else toast('Generation finished', { description: 'Its element was removed, so the result is in the library only.' });
	} catch (error) {
		report(title, error);
	} finally {
		placeholder?.release();
	}
}

const projectDir = (): string | undefined => editorSession()?.project.dir();

/** Jobs a placeholder on the canvas is waiting for. */
const following = new Set<string>();
const recovering = new Set<string>();

/**
 * Brings into the library what paid jobs of the project at `dir` made, or are
 * still making, that nothing took: the app quit while they ran.
 */
export async function recover(world: World, dir: string): Promise<void> {
	for (const found of await unclaimedJobs(dir)) {
		if (following.has(found.id) || recovering.has(found.id)) continue;
		recovering.add(found.id);
		void (async () => {
			const job = isTerminal(found) ? found : await followJob(found, () => {});
			if (job.status !== 'succeeded') throw new Error(jobFailure(job));
			// The project may have been closed meanwhile; its next opening brings the files in.
			if (projectDir() !== dir) return;
			const library = getLibrary(world);
			for (const file of job.assets) await storeFile(library, job, file);
			await claimJob(job.id);
			toast('Generation recovered', { description: 'It finished after the app was closed. It is in the library.' });
		})()
			.catch((error) => report('Generation failed', error))
			.finally(() => recovering.delete(found.id));
	}
}

const stem = (asset: Asset): string => assetName(asset).replace(/\.[^.]+$/, '');

/** Fills a prompt's placeholder with what it stood in for, named after it. */
function land(world: World, placeholder: Entity, asset: Asset): void {
	const editor = getDocumentEditor(world);
	const name = getNextName(world, stem(asset));

	if (asset.type === 'AUDIO') {
		// A sound is an element of its own, not a paint: it takes the
		// placeholder's place, and its selection.
		const parent = getParentEntity(placeholder);
		const props = authoredElement(placeholder)?.props ?? {};
		const selected = placeholder.has(Selected);
		if (!parent) return;
		const [audio] = editor.insertElement(parent, () => (
			<Audio name={name} src={asset.path} x={props.x as number} y={props.y as number} width={props.width as number} height={props.height as number} />
		), placeholder);
		editor.remove(placeholder);
		if (audio && selected) editor.select(audio, { extend: true });
		return;
	}

	editor.insertElement(placeholder, () => (
		asset.type === 'VIDEO' ? <VideoPaint src={asset.path} /> : <ImagePaint src={asset.path} />
	));
	editor.editProperty(placeholder, 'name', name);

	// The box was a guess at the result's proportions (a model may not take
	// the aspect ratio asked for); the width stays, the height follows.
	const size = placeholder.get(Size);
	if ('width' in asset && asset.width > 0 && size) {
		const height = Math.round((size.width * asset.height) / asset.width);
		if (Math.abs(height - size.height) > 1) editor.editProperty(placeholder, 'height', height);
	}
}

/**
 * Lays a transform's result over the paint it was made from, which is hidden
 * — not removed — so the original is a toggle away. Media that is the node's
 * own (`<image src>`) has no paint to hide; its `src` is pointed at the
 * result instead.
 */
function overlay(world: World, node: Entity, paintSource: string | undefined, asset: Asset): void {
	const editor = getDocumentEditor(world);
	const fills = node.get(Cache)?.fills ?? [];
	const paint = (paintSource && fills.find((fill) => fill.get(Source)?.value === paintSource)) || topMedia(node)?.paint;

	if (!paint || paint === node || !paint.has(Paint)) {
		editor.editProperty(node, 'src', asset.path);
		return;
	}

	// The new paint is drawn the way the old one was: fit, opacity, blending.
	const props = { ...authoredElement(paint)?.props };
	delete props.src;
	delete props.hidden;
	editor.editProperty(paint, 'hidden', true);
	editor.insertElement(node, () => renderAuthored({
		tag: asset.type === 'VIDEO' ? 'videoPaint' : 'imagePaint',
		props: { ...props, src: asset.path },
		children: [],
	}));
}

/** Tells the user why a generation came to nothing. */
function report(title: string, error: unknown): void {
	console.error(`[generate] ${title}:`, error);
	toast.error(title, { description: error instanceof Error ? error.message : String(error) });
}
