import numpy as np
from sim import simulate_errors
from scipy.stats import norm

def find_phi_fixed_budget_binary_search(rng, phi, phi_max, phi_min, m_exploration, budget, safeguard=1, conf=0.95):
    N_min = max(np.pi//(2*phi_max), 1)
    N_max = max(np.pi//(2*phi_min), 1)
    N = max(1, N_min)
    
    phi_hat = simulate_errors(rng, phi, m_exploration, N)
    budget_used = m_exploration * N
    
    phi_1 = norm.ppf(1 - conf, phi_hat, np.sqrt(1 / (4 * m_exploration * N**2)))
    
    lb = N_min
    ub = N_max
    N += (ub - N) // 2
    
    done = False
    while not done:
        phi_hat = simulate_errors(rng, phi, m_exploration, N)
        budget_used += m_exploration * N
        
        temp_N = N
        if phi_hat < phi_1:
            N -= (N - lb) // 2
            ub = temp_N
        else:
            N += (ub - N) // 2
            lb = temp_N
            
            # update phi_1
            phi_1 = norm.ppf(1 - conf, phi_hat, np.sqrt(1 / (4 * m_exploration * N**2)))
        
        if temp_N == N or N < N_min or N > N_max or budget_used >= budget:
            done = True
    
    remaining_budget = budget - budget_used
    if remaining_budget <= 0:
        return phi_hat, budget_used
    
    N = max(N - safeguard, 1) # to avoid overshooting
    m = int(remaining_budget/N)
    
    phi_hat = simulate_errors(rng, phi, m, N)
    budget_used += m * N
    
    return phi_hat, budget_used