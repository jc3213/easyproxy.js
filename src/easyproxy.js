class EasyProxy {
    static #instances = new Set();
    static #tlds = new Set([ 'ac', 'co', 'com', 'edu', 'go', 'gov', 'ne', 'net', 'or', 'org', 'sch' ]);
    static #pacScript = '\n\
function FindProxyForURL(url, host) {\n\
    for (;;) {\n\
        var proxy = RULES[host];\n\n\
        if (proxy) {\n            return proxy;\n        }\n\n\
        var dot = host.indexOf(".");\n\n\
        if (dot < 0) {\n            return "DIRECT";\n        }\n\n\
        host = host.substring(dot + 1);\n\
    }\n\
}';

    static getScript(instances) {
        let proxies = [];
        let scripts = [];

        for (let i of instances) {
            let global = i.#routing['*'];

            if (global) {
                return 'function FindProxyForURL(url, host) {\n    return "' + global + '";\n}\n';
            }

            for (let entries of i.#ruleMap) {
                let proxy = entries[0];
                let rules = entries[1];

                if (rules.size === 0) {
                    continue;
                }

                let id;

                if (proxy === 'DIRECT') {
                    id = '"DIRECT"';
                } else {
                    id = 'PROXY' + proxies.length;
                    proxies.push('var ' + id + ' = "' + proxy + '";');
                }

                for (let r of rules) {
                    scripts.push('    "' + r + '": ' + id);
                }
            }
        }

        if (proxies.length === 0) {
            return 'function FindProxyForURL(url, host) {\n    return "DIRECT";\n}\n';
        }

        return proxies.join('\n') + '\n\nvar RULES = {\n' + scripts.join(',\n') + '\n};\n' + EasyProxy.#pacScript;
    }

    static get pacScript() {
        return EasyProxy.getScript(EasyProxy.#instances);
    }

    static makeRule(host) {
        let array = host.split('.');

        if (array.length < 2) {
            return host;
        }

        let sbd = array.at(-3);
        let sld = array.at(-2);
        let tld = array.at(-1);

        if (sbd && EasyProxy.#tlds.has(sld)) {
            return sbd + '.' + sld + '.' +tld;
        }

        return sld + '.' +tld;
    }

    #ruleMap = new Map();
    #routing = {};

    constructor() {
        EasyProxy.#instances.add(this);
    }

    get routing() {
        return this.#routing;
    }

    get pacScript() {
        return EasyProxy.getScript([this]);
    }

    getScript(proxy) {
        let rules = this.#ruleMap.get(proxy);

        if (rules === undefined || rules.size === 0) {
            return 'function FindProxyForURL(url, host) {\n    return "DIRECT";\n}\n';
        }

        if (rules.has('*')) {
            return 'function FindProxyForURL(url, host) {\n    return "' + proxy + '";\n}\n';
        }

        let scripts = [];

        for (let r of rules) {
            scripts.push('    "' + r + '": PROXY');
        }

        return 'var PROXY = "' + proxy + '";\n\nvar RULES = {\n' + scripts.join(',\n') + '\n};\n' + EasyProxy.#pacScript;
    }

    addProxy(proxy, rules) {
        let ruleMap = this.#ruleMap;
        let routing = this.#routing;
        let oldRules = ruleMap.get(proxy);

        if (oldRules) {
            for (let i of oldRules) {
                if (routing[i] === proxy) {
                    delete routing[i];
                }
            }
        }

        if (!Array.isArray(rules)) {
            ruleMap.set(proxy, new Set());
            return true;
        }

        let newSet = new Set();

        for (let i = 0, l = rules.length; i < l; i++) {
            let rule = rules[i];
            let findProxy = routing[rule];

            if (findProxy !== undefined && findProxy !== proxy) {
                let lastRules = ruleMap.get(findProxy);

                if (lastRules) {
                    lastRules.delete(rule);
                }
            }

            routing[rule] = proxy;
            newSet.add(rule);
        }

        ruleMap.set(proxy, newSet);
        return true;
    }

    removeProxy(proxy) {
        let ruleMap = this.#ruleMap;
        let rules = ruleMap.get(proxy);

        if (rules === undefined) {
            return false;
        }

        let routing = this.#routing;

        for (let r of rules) {
            if (routing[r] === proxy) {
                delete routing[r];
            }
        }

        ruleMap.delete(proxy);
        return true;
    }

    hasProxy(proxy) {
        return this.#ruleMap.has(proxy);
    }

    findProxy(host) {
        let routing = this.#routing;

        for (;;) {
            let proxy = routing[host];

            if (proxy) {
                return proxy;
            }

            let dot = host.indexOf('.');

            if (dot < 0) {
                return;
            }

            host = host.substring(dot + 1);
        }
    }

    listProxies() {
        return Array.from(this.#ruleMap.keys());
    }

    addRule(proxy, rule) {
        let ruleMap = this.#ruleMap;
        let ruleSet = ruleMap.get(proxy);

        if (ruleSet === undefined) {
            ruleSet = new Set();
            ruleMap.set(proxy, ruleSet);
        }

        if (Array.isArray(rule)) {
            let added = false;

            for (let i = 0, l = rule.length; i < l; i++) {
                let r = rule[i];

                if (routing[r] === undefined) {
                    added = true;
                    routing[r] = proxy;
                    ruleSet.add(r);
                }
            }

            return added;
        } else if (typeof rule === 'string') {
            if (routing[rule] === undefined) {
                routing[rule] = proxy;
                ruleSet.add(rule);
                return true;
            }
        }

        return false;
    }

    removeRule(proxy, rule) {
        let ruleSet = this.#ruleMap.get(proxy);

        if (ruleSet === undefined) {
            return false;
        }

        let routing = this.#routing;

        if (Array.isArray(rule)) {
            let removed = false;

            for (let i = 0, l = rule.length; i < l; i++) {
                let r = rule[i];

                if (routing[r] === proxy) {
                    removed = true;
                    delete routing[r];
                    ruleSet.delete(r);
                }
            }

            return removed;
        } else if (typeof rule === 'string') {
            if (routing[rule] === proxy) {
                delete routing[rule];
                ruleSet.delete(rule);
                return true;
            }
        }

        return false;
    }

    hasRule(rule) {
        return rule in this.#routing;
    }

    getRules(proxy) {
        let ruleMap = this.#ruleMap;

        if (typeof proxy === 'string') {
            let ruleSet = ruleMap.get(proxy);

            if (ruleSet !== undefined) {
                return Array.from(coreSet);
            }

            return;
        }

        if (proxy === undefined || proxy === null) {
            proxy = ruleMap.keys();
        } else if (!Array.isArray(proxy)) {
            return;
        }

        let result = {};

        for (let p of proxy) {
            let lastSet = ruleMap.get(p);
            result[p] = Array.from(lastSet);
        }

        return result;
    }

    clearRules(proxy) {
        let ruleMap = this.#ruleMap;
        let routing = this.#routing;

        if (typeof proxy === 'string') {
            let ruleSet = ruleMap.get(proxy);

            if (ruleSet !== undefined) {
                if (ruleSet.size > 0) {
                    for (let r of ruleSet) {
                        delete routing[r];
                    }

                    ruleSet.clear();
                }

                return true;
            }
        }

        if (proxy === undefined || proxy === null) {
            proxy = ruleMap.keys();
        } else if (!Array.isArray(proxy)) {
            return false;
        }

        for (let p of proxy) {
            let lastSet = ruleMap.get(p);
            
            if (lastSet.size > 0) {
                for (let l of lastSet) {
                    if (routing[l] === proxy) {
                        delete routing[l];
                    }
                }
            }

            lastSet.clear();
        }

        return true;
    }

    listRules() {
        let rules = [];

        for (let r of this.#ruleMap.values()) {
            rules.push(Array.from(r));
        }

        return rules;
    }

    destroy() {
        this.#ruleMap.clear();
        this.#routing = {};
        EasyProxy.#instances.delete(this);
        return true;
    }
}
