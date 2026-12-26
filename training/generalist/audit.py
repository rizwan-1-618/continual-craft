"""Verify aggregate counts, private lineage and the final checkpoints offline."""
import csv
import json
from hashlib import sha256
from pathlib import Path
import sys


def verify(folder, results):
    def read(file):
        return json.loads((folder / file).read_text())

    def digest(file):
        return sha256((folder / file).read_bytes()).hexdigest()

    def records(name):
        with (results / (name + '.csv')).open(newline='') as f:
            return list(csv.DictReader(f))

    def check(ok, message):
        if not ok:
            raise ValueError(message)

    root = read('selection.json')
    follow = read('search-selection.json')
    check(root['checkpoint'] == digest('candidate.json') == follow['source'], 'Candidate mismatch')
    check(digest('search-candidate.json') == follow['hash'], 'Search candidate mismatch')
    check(root['trainingHash'] == digest('training.json'), 'Training changed')
    for name, checksum in read('search-training.json')['inputs'].items():
        check(checksum == digest(name), name)
    for run in read('training.json')['runs'] + read('search-training.json')['runs'] + read('compact-training.json'):
        check(digest(run['name'] + '.net.json') == run['sha256'], run['name'])

    selected = read('search-candidate.json')
    check(selected['ranker']['layers'] == read(follow['selected'] + '.net.json')['layers'], 'Search weights')
    combined = read('combined.json')
    check(combined.pop('ranker') == selected['ranker'], 'Combined weights')
    combined['version'] = 'minecraft-online-v3'
    check(combined == read('v3-search.json'), 'Combined online state')
    check(all(r['checkpoint'] == digest('combined.json') for r in records('combined')), 'Combined checkpoint')
    for row in records('orders'):
        n, wins, gained, lost, shared = (int(row[k]) for k in ('cases', 'wins', 'gainedVsV3', 'lostVsV3', 'equalWins'))
        check(0 <= wins <= n and gained + shared == wins and wins + lost <= n, row['id'])
        check(int(row['cost']) >= int(row['steps']), 'Invalid capped steps')
    for file in ('search', 'search-size', 'search-control', 'search-retention', 'combined'):
        rows = records(file)
        check(rows, file)
        for r in rows:
            check(0 <= int(r['wins']) <= int(r['cases']), file)
            if file == 'search':
                failures = r['failedSeeds'].split()
                check(len(set(failures)) == int(r['cases']) - int(r['wins']), 'Inconsistent misses')
            if file == 'search-control':
                check(sum(int(r[k]) for k in ('wins', 'cap', 'stopped')) == int(r['cases']), 'Control totals')
    for r in records('autonomy'):
        check(int(r['started']) == sum(int(r[k]) for k in ('completed', 'blocked', 'budget')), 'Session totals')
        check(int(r['started']) <= int(r['slots']), 'Proposal overrun')
    for r in records('routes'):
        check(int(r['acquired']) == sum(int(r['correct' + d]) for d in ('North', 'East', 'South')), 'Route totals')
    print('Verified model lineage and aggregate counts in', results)
    for model in ('candidate', 'search-candidate', 'v3-search', 'combined'):
        print(model, digest(model + '.json'))


if __name__ == '__main__':
    folder = Path(sys.argv[1])
    verify(folder, Path(sys.argv[2]) if len(sys.argv) > 2 else folder / 'reports')
